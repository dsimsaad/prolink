-- ==============================================================================
-- Migration: 016_direct_professional_requests.sql
-- Purpose: Support direct customer-to-professional job requests using public.jobs,
--          starting price on professional_profiles, directory stats & popular public
--          jobs RPCs, and direct job request notifications.
-- Run order: 16 (run after migrations 001 through 015).
-- ==============================================================================

-- 1. Direct request columns on public.jobs
ALTER TABLE public.jobs
    ADD COLUMN IF NOT EXISTS target_professional_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS preferred_date date;

ALTER TABLE public.jobs
    DROP CONSTRAINT IF EXISTS chk_jobs_not_self_targeted;

ALTER TABLE public.jobs
    ADD CONSTRAINT chk_jobs_not_self_targeted CHECK (
        target_professional_id IS NULL OR target_professional_id <> customer_id
    );

CREATE INDEX IF NOT EXISTS idx_jobs_target_professional
    ON public.jobs (target_professional_id)
    WHERE target_professional_id IS NOT NULL;

COMMENT ON COLUMN public.jobs.target_professional_id IS 'Optional approved professional targeted by a direct customer job request. NULL for open marketplace jobs.';
COMMENT ON COLUMN public.jobs.preferred_date IS 'Optional preferred service date requested by the customer.';

-- 2. Optional starting price on public.professional_profiles
ALTER TABLE public.professional_profiles
    ADD COLUMN IF NOT EXISTS starting_price numeric(10,2);

ALTER TABLE public.professional_profiles
    DROP CONSTRAINT IF EXISTS chk_professional_profiles_starting_price;

ALTER TABLE public.professional_profiles
    ADD CONSTRAINT chk_professional_profiles_starting_price CHECK (
        starting_price IS NULL OR starting_price >= 0
    );

COMMENT ON COLUMN public.professional_profiles.starting_price IS 'Optional starting charge or visit fee displayed in the professional directory (PKR).';

-- 3. Tighten jobs SELECT & INSERT RLS policies for direct requests
DROP POLICY IF EXISTS "jobs_select_authorized" ON public.jobs;
CREATE POLICY "jobs_select_authorized"
    ON public.jobs
    FOR SELECT
    TO authenticated
    USING (
        customer_id = (SELECT auth.uid())
        OR
        (
            status IN ('Open', 'Offers received')
            AND customer_id <> (SELECT auth.uid())
            AND public.is_approved_professional((SELECT auth.uid()))
            AND (
                target_professional_id IS NULL
                OR target_professional_id = (SELECT auth.uid())
            )
        )
        OR
        (
            assigned_professional_id = (SELECT auth.uid())
            AND public.is_approved_professional((SELECT auth.uid()))
        )
        OR
        public.is_admin()
    );

DROP POLICY IF EXISTS "jobs_insert_customer" ON public.jobs;
CREATE POLICY "jobs_insert_customer"
    ON public.jobs
    FOR INSERT
    TO authenticated
    WITH CHECK (
        customer_id = (SELECT auth.uid())
        AND status IN ('Draft', 'Open')
        AND (
            target_professional_id IS NULL
            OR (
                target_professional_id <> (SELECT auth.uid())
                AND public.is_approved_professional(target_professional_id)
            )
        )
    );

-- 4. Marketplace directory stats RPC (completed job counts & typical/starting price)
CREATE OR REPLACE FUNCTION public.get_marketplace_directory_stats()
RETURNS TABLE (
    profile_id uuid,
    completed_jobs_count bigint,
    typical_price numeric(10,2),
    starting_price numeric(10,2)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        pp.profile_id,
        COALESCE(c.completed_count, 0)::bigint AS completed_jobs_count,
        COALESCE(pp.starting_price, o.min_price)::numeric(10,2) AS typical_price,
        pp.starting_price::numeric(10,2) AS starting_price
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.profile_id
    LEFT JOIN (
        SELECT
            j.assigned_professional_id AS prof_id,
            count(*)::bigint AS completed_count
        FROM public.jobs j
        WHERE j.status = 'Completed'
          AND j.assigned_professional_id IS NOT NULL
        GROUP BY j.assigned_professional_id
    ) c ON c.prof_id = pp.profile_id
    LEFT JOIN (
        SELECT
            o2.professional_id AS prof_id,
            min(o2.price)::numeric(10,2) AS min_price
        FROM public.offers o2
        WHERE o2.status IN ('pending', 'accepted')
          AND o2.price > 0
        GROUP BY o2.professional_id
    ) o ON o.prof_id = pp.profile_id
    WHERE pp.status = 'approved'
      AND COALESCE(p.is_suspended, false) = false;
$$;

COMMENT ON FUNCTION public.get_marketplace_directory_stats() IS 'Returns completed job counts and starting/typical offer prices for approved, non-suspended professionals.';

REVOKE EXECUTE ON FUNCTION public.get_marketplace_directory_stats() FROM public;
REVOKE EXECUTE ON FUNCTION public.get_marketplace_directory_stats() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_marketplace_directory_stats() TO authenticated;

-- 5. Popular public jobs RPC (no customer PII, excludes drafts & direct requests)
CREATE OR REPLACE FUNCTION public.get_popular_public_jobs(
    p_limit int DEFAULT 6
)
RETURNS TABLE (
    id uuid,
    title text,
    category_id bigint,
    area_id bigint,
    budget_min numeric(10,2),
    budget_max numeric(10,2),
    urgency text,
    status text,
    offer_count bigint,
    created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        j.id,
        j.title,
        j.category_id,
        j.area_id,
        j.budget_min,
        j.budget_max,
        j.urgency,
        j.status,
        count(o.id)::bigint AS offer_count,
        j.created_at
    FROM public.jobs j
    LEFT JOIN public.offers o
        ON o.job_id = j.id
       AND o.status IN ('pending', 'accepted')
    WHERE j.target_professional_id IS NULL
      AND j.status IN ('Open', 'Offers received', 'Assigned', 'In progress', 'Completed')
    GROUP BY j.id
    ORDER BY count(o.id) DESC, j.created_at DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 6), 24));
$$;

COMMENT ON FUNCTION public.get_popular_public_jobs(int) IS 'Returns popular public marketplace jobs ordered by offer activity and recency without customer PII.';

REVOKE EXECUTE ON FUNCTION public.get_popular_public_jobs(int) FROM public;
REVOKE EXECUTE ON FUNCTION public.get_popular_public_jobs(int) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_popular_public_jobs(int) TO authenticated;

-- 6. Direct job request notification RPC (used when Supabase fallback creates a direct request)
CREATE OR REPLACE FUNCTION public.notify_direct_job_request(
    p_job_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_job record;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Caller must be authenticated.'
            USING ERRCODE = '42501';
    END IF;

    SELECT id, customer_id, target_professional_id, title, urgency, status
    INTO v_job
    FROM public.jobs
    WHERE id = p_job_id
    LIMIT 1;

    IF v_job.id IS NULL OR v_job.customer_id <> v_user_id THEN
        RAISE EXCEPTION 'Forbidden: Only the requesting customer can trigger this notification.'
            USING ERRCODE = '42501';
    END IF;

    IF v_job.target_professional_id IS NULL OR v_job.status = 'Draft' THEN
        RETURN;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.user_id = v_job.target_professional_id
          AND n.type = 'direct_job_request'
          AND n.payload->>'job_id' = v_job.id::text
    ) THEN
        RETURN;
    END IF;

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_job.target_professional_id,
        'direct_job_request',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'urgency', v_job.urgency,
            'direct', true
        ),
        now()
    );
END;
$$;

COMMENT ON FUNCTION public.notify_direct_job_request(uuid) IS 'Inserts a single direct_job_request notification for the targeted professional of a customer job.';

REVOKE EXECUTE ON FUNCTION public.notify_direct_job_request(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.notify_direct_job_request(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.notify_direct_job_request(uuid) TO authenticated;

-- 7. Optional profile / marketplace cover image for professionals
ALTER TABLE public.professional_profiles
    ADD COLUMN IF NOT EXISTS avatar_url text;

ALTER TABLE public.professional_profiles
    DROP CONSTRAINT IF EXISTS chk_professional_profiles_avatar_url;

ALTER TABLE public.professional_profiles
    ADD CONSTRAINT chk_professional_profiles_avatar_url CHECK (
        avatar_url IS NULL OR length(avatar_url) <= 250000
    );

COMMENT ON COLUMN public.professional_profiles.avatar_url IS 'Optional custom marketplace photo (HTTPS URL, local path, or compact JPEG/WebP data URI).';

CREATE OR REPLACE FUNCTION public.update_my_professional_avatar(
    p_avatar_url text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_clean text;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL OR NOT public.is_approved_professional(v_user_id) THEN
        RAISE EXCEPTION 'Unauthorized: Only approved professionals can update their profile photo.'
            USING ERRCODE = '42501';
    END IF;

    v_clean := NULLIF(TRIM(COALESCE(p_avatar_url, '')), '');
    IF v_clean IS NOT NULL THEN
        IF length(v_clean) > 250000 THEN
            RAISE EXCEPTION 'Image is too large. Please upload a smaller photo.'
                USING ERRCODE = '22023';
        END IF;
        IF v_clean !~ '^(https?://|data:image/(jpeg|jpg|png|webp);base64,|/)' THEN
            RAISE EXCEPTION 'Invalid photo format. Use an uploaded image or HTTPS image URL.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    UPDATE public.professional_profiles
    SET avatar_url = v_clean,
        updated_at = now()
    WHERE profile_id = v_user_id;
END;
$$;

COMMENT ON FUNCTION public.update_my_professional_avatar(text) IS 'Allows approved professionals to save or clear their marketplace profile image.';

REVOKE EXECUTE ON FUNCTION public.update_my_professional_avatar(text) FROM public;
REVOKE EXECUTE ON FUNCTION public.update_my_professional_avatar(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_my_professional_avatar(text) TO authenticated;
