-- ==============================================================================
-- Migration: 027_marketplace_insights_rpc.sql
-- Purpose: Provide a SECURITY DEFINER RPC (get_marketplace_insights_snapshot)
--          returning anonymized, platform-wide aggregated marketplace demand,
--          historical revenue, category supply, and service-area metrics for
--          approved professionals and administrators without exposing PII.
-- Order: 27 (Run after migrations 001 through 026)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_marketplace_insights_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_allowed boolean;
    v_result jsonb;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Authentication required to access marketplace insights.'
            USING ERRCODE = '42501';
    END IF;

    v_is_allowed := public.is_admin() OR public.is_approved_professional(v_user_id);
    IF NOT COALESCE(v_is_allowed, false) THEN
        RAISE EXCEPTION 'Forbidden: Only approved professionals and administrators can access marketplace insights.'
            USING ERRCODE = '42501';
    END IF;

    WITH accepted_offers AS (
        SELECT
            o.job_id,
            MAX(o.price)::numeric(12,2) AS agreed_price
        FROM public.offers o
        WHERE o.status = 'accepted'
        GROUP BY o.job_id
    ),
    posted_jobs AS (
        SELECT
            j.id,
            j.category_id,
            j.area_id,
            j.status,
            j.urgency,
            j.created_at,
            COALESCE(j.professional_marked_done_at, j.updated_at, j.created_at) AS completed_at,
            COALESCE(ao.agreed_price, 0)::numeric(12,2) AS agreed_price
        FROM public.jobs j
        LEFT JOIN accepted_offers ao ON ao.job_id = j.id
        WHERE j.status <> 'Draft'
    ),
    monthly_category_agg AS (
        SELECT
            to_char(pj.created_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM') AS month_key,
            EXTRACT(YEAR FROM pj.created_at AT TIME ZONE 'Asia/Karachi')::int AS year_num,
            EXTRACT(MONTH FROM pj.created_at AT TIME ZONE 'Asia/Karachi')::int AS month_num,
            pj.category_id,
            COUNT(*)::int AS total_jobs,
            COUNT(*) FILTER (WHERE pj.status IN ('Open', 'Offers received'))::int AS open_jobs,
            COUNT(*) FILTER (WHERE pj.status IN ('Assigned', 'In progress', 'Completed'))::int AS filled_jobs,
            COUNT(*) FILTER (WHERE pj.status = 'Completed')::int AS completed_jobs,
            COUNT(*) FILTER (WHERE pj.status IN ('Cancelled', 'Expired'))::int AS cancelled_jobs,
            COUNT(*) FILTER (WHERE pj.urgency = 'urgent')::int AS urgent_jobs,
            COALESCE(SUM(pj.agreed_price) FILTER (WHERE pj.status = 'Completed'), 0)::numeric(14,2) AS completed_revenue_pkr
        FROM posted_jobs pj
        GROUP BY 1, 2, 3, 4
    ),
    approved_pros AS (
        SELECT
            pp.profile_id,
            pp.availability,
            pp.starting_price,
            pp.avg_rating_bayes,
            pp.rating_count
        FROM public.professional_profiles pp
        JOIN public.profiles p ON p.id = pp.profile_id
        WHERE pp.status = 'approved'
          AND COALESCE(p.is_suspended, false) = false
    ),
    category_supply_agg AS (
        SELECT
            c.id AS category_id,
            COUNT(DISTINCT ap.profile_id)::int AS approved_pros,
            COUNT(DISTINCT ap.profile_id) FILTER (WHERE ap.availability = 'available')::int AS available_pros,
            ROUND(AVG(ap.starting_price) FILTER (WHERE ap.starting_price IS NOT NULL AND ap.starting_price > 0), 2) AS avg_starting_price
        FROM public.categories c
        LEFT JOIN public.professional_skills ps ON ps.category_id = c.id
        LEFT JOIN approved_pros ap ON ap.profile_id = ps.professional_id
        WHERE c.is_active = true
        GROUP BY c.id
    ),
    area_supply AS (
        SELECT
            pa.area_id,
            COUNT(DISTINCT ap.profile_id)::int AS approved_pros,
            COUNT(DISTINCT ap.profile_id) FILTER (WHERE ap.availability = 'available')::int AS available_pros
        FROM public.professional_areas pa
        JOIN approved_pros ap ON ap.profile_id = pa.professional_id
        GROUP BY pa.area_id
    ),
    area_demand_agg AS (
        SELECT
            a.id AS area_id,
            a.name AS area_name,
            a.lat,
            a.lng,
            COUNT(pj.id)::int AS total_jobs,
            COUNT(pj.id) FILTER (WHERE pj.status IN ('Open', 'Offers received'))::int AS open_jobs,
            COUNT(pj.id) FILTER (WHERE pj.status = 'Completed')::int AS completed_jobs,
            COUNT(pj.id) FILTER (WHERE pj.created_at >= now() - interval '90 days')::int AS jobs_last_90d,
            COALESCE(SUM(pj.agreed_price) FILTER (WHERE pj.status = 'Completed'), 0)::numeric(14,2) AS completed_revenue_pkr,
            COALESCE(asup.approved_pros, 0)::int AS approved_pros,
            COALESCE(asup.available_pros, 0)::int AS available_pros
        FROM public.areas a
        LEFT JOIN posted_jobs pj ON pj.area_id = a.id
        LEFT JOIN area_supply asup ON asup.area_id = a.id
        GROUP BY a.id, a.name, a.lat, a.lng, asup.approved_pros, asup.available_pros
    ),
    platform_summary AS (
        SELECT
            COUNT(*)::int AS total_posted_jobs,
            COUNT(*) FILTER (WHERE status = 'Completed')::int AS total_completed_jobs,
            COUNT(*) FILTER (WHERE status IN ('Open', 'Offers received'))::int AS total_open_jobs,
            COUNT(*) FILTER (WHERE status IN ('Assigned', 'In progress', 'Completed'))::int AS total_filled_jobs,
            COALESCE(SUM(agreed_price) FILTER (WHERE status = 'Completed'), 0)::numeric(14,2) AS total_revenue_pkr,
            MIN(created_at) AS earliest_job_at,
            MAX(created_at) AS latest_job_at
        FROM posted_jobs
    )
    SELECT jsonb_build_object(
        'categories', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object('id', c.id, 'name', c.name)
                    ORDER BY c.name ASC
                )
                FROM public.categories c
                WHERE c.is_active = true
            ),
            '[]'::jsonb
        ),
        'monthly_category', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'month_key', m.month_key,
                        'year', m.year_num,
                        'month', m.month_num,
                        'category_id', m.category_id,
                        'total_jobs', m.total_jobs,
                        'open_jobs', m.open_jobs,
                        'filled_jobs', m.filled_jobs,
                        'completed_jobs', m.completed_jobs,
                        'cancelled_jobs', m.cancelled_jobs,
                        'urgent_jobs', m.urgent_jobs,
                        'completed_revenue_pkr', m.completed_revenue_pkr
                    )
                    ORDER BY m.month_key ASC, m.category_id ASC
                )
                FROM monthly_category_agg m
            ),
            '[]'::jsonb
        ),
        'category_supply', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'category_id', cs.category_id,
                        'approved_pros', cs.approved_pros,
                        'available_pros', cs.available_pros,
                        'avg_starting_price', cs.avg_starting_price
                    )
                    ORDER BY cs.category_id ASC
                )
                FROM category_supply_agg cs
            ),
            '[]'::jsonb
        ),
        'area_demand', COALESCE(
            (
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'area_id', ad.area_id,
                        'area_name', ad.area_name,
                        'lat', ad.lat,
                        'lng', ad.lng,
                        'total_jobs', ad.total_jobs,
                        'open_jobs', ad.open_jobs,
                        'completed_jobs', ad.completed_jobs,
                        'jobs_last_90d', ad.jobs_last_90d,
                        'completed_revenue_pkr', ad.completed_revenue_pkr,
                        'approved_pros', ad.approved_pros,
                        'available_pros', ad.available_pros
                    )
                    ORDER BY ad.total_jobs DESC, ad.area_name ASC
                )
                FROM area_demand_agg ad
            ),
            '[]'::jsonb
        ),
        'summary', (
            SELECT jsonb_build_object(
                'total_posted_jobs', ps.total_posted_jobs,
                'total_completed_jobs', ps.total_completed_jobs,
                'total_open_jobs', ps.total_open_jobs,
                'total_filled_jobs', ps.total_filled_jobs,
                'total_revenue_pkr', ps.total_revenue_pkr,
                'total_approved_pros', (SELECT COUNT(*)::int FROM approved_pros),
                'total_available_pros', (SELECT COUNT(*)::int FROM approved_pros WHERE availability = 'available'),
                'earliest_job_at', ps.earliest_job_at,
                'latest_job_at', ps.latest_job_at
            )
            FROM platform_summary ps
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_marketplace_insights_snapshot() IS
    'Returns anonymized platform-wide service demand, historical revenue, supply, and area aggregates for approved professionals and administrators.';

REVOKE EXECUTE ON FUNCTION public.get_marketplace_insights_snapshot() FROM public;
REVOKE EXECUTE ON FUNCTION public.get_marketplace_insights_snapshot() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_marketplace_insights_snapshot() TO authenticated;
