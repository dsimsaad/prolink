-- Migration: 020_job_opportunity_and_admin_announcements.sql
-- Purpose: Add RPC to notify relevant approved professionals when a job is posted/published,
--          and add admin_announcements table + RPC for targeting announcements to Customers,
--          Professionals, or Both via public.notifications.
-- Run order: 20 (run after migrations 001 through 019).

-- 1. Admin announcements audit/history table
CREATE TABLE IF NOT EXISTS public.admin_announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    audience text NOT NULL CHECK (audience IN ('customers', 'professionals', 'both')),
    title text NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 120),
    message text NOT NULL CHECK (length(trim(message)) BETWEEN 5 AND 1000),
    recipient_count int NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.admin_announcements IS 'Broadcast announcements sent by platform administrators to customers, professionals, or both.';

CREATE INDEX IF NOT EXISTS idx_admin_announcements_created_at
    ON public.admin_announcements (created_at DESC);

ALTER TABLE public.admin_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_announcements_select_admin" ON public.admin_announcements;
CREATE POLICY "admin_announcements_select_admin"
    ON public.admin_announcements
    FOR SELECT
    TO authenticated
    USING (public.is_admin());

-- 2. RPC: Notify matching/relevant approved professionals when a job is posted or published
CREATE OR REPLACE FUNCTION public.notify_job_opportunity_professionals(
    p_job_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_job record;
    v_inserted_count integer := 0;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Caller must be authenticated.'
            USING ERRCODE = '42501';
    END IF;

    IF p_job_id IS NULL THEN
        RAISE EXCEPTION 'Forbidden: Invalid job identifier.'
            USING ERRCODE = '42501';
    END IF;

    SELECT
        j.id,
        j.customer_id,
        j.title,
        j.urgency,
        j.status,
        j.category_id,
        j.area_id,
        j.target_professional_id,
        c.name AS category_name,
        a.name AS area_name
    INTO v_job
    FROM public.jobs j
    LEFT JOIN public.categories c ON c.id = j.category_id
    LEFT JOIN public.areas a ON a.id = j.area_id
    WHERE j.id = p_job_id
    LIMIT 1;

    IF v_job.id IS NULL OR (v_job.customer_id <> v_user_id AND NOT public.is_admin()) THEN
        RAISE EXCEPTION 'Forbidden: Only the requesting customer or an administrator can notify matching professionals.'
            USING ERRCODE = '42501';
    END IF;

    IF v_job.status NOT IN ('Open', 'Offers received') OR v_job.target_professional_id IS NOT NULL THEN
        RETURN 0;
    END IF;

    WITH matched AS (
        SELECT
            pp.profile_id,
            EXISTS (
                SELECT 1
                FROM public.professional_areas pa
                WHERE pa.professional_id = pp.profile_id
                  AND pa.area_id = v_job.area_id
            ) AS area_matched
        FROM public.professional_profiles pp
        JOIN public.profiles p ON p.id = pp.profile_id
        WHERE pp.status = 'approved'
          AND COALESCE(p.is_suspended, false) = false
          AND COALESCE(pp.availability, 'available') <> 'offline'
          AND pp.profile_id <> v_job.customer_id
          AND (
              EXISTS (
                  SELECT 1
                  FROM public.professional_skills ps
                  WHERE ps.professional_id = pp.profile_id
                    AND ps.category_id = v_job.category_id
              )
              OR COALESCE(pp.notification_preference, 'matching_only') = 'all_jobs'
          )
          AND NOT EXISTS (
              SELECT 1
              FROM public.notifications n
              WHERE n.user_id = pp.profile_id
                AND n.type = 'new_job_match'
                AND n.payload->>'job_id' = v_job.id::text
          )
        ORDER BY
            CASE
                WHEN EXISTS (
                    SELECT 1
                    FROM public.professional_areas pa2
                    WHERE pa2.professional_id = pp.profile_id
                      AND pa2.area_id = v_job.area_id
                ) THEN 0
                ELSE 1
            END,
            CASE WHEN COALESCE(pp.availability, 'available') = 'available' THEN 0 ELSE 1 END,
            COALESCE(pp.avg_rating_bayes, 0) DESC,
            pp.applied_at ASC
        LIMIT 100
    )
    INSERT INTO public.notifications (user_id, type, payload, created_at)
    SELECT
        matched.profile_id,
        'new_job_match',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'urgency', v_job.urgency,
            'category_id', v_job.category_id,
            'category_name', v_job.category_name,
            'area_id', v_job.area_id,
            'area_name', v_job.area_name,
            'area_matched', matched.area_matched
        ),
        now()
    FROM matched;

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    RETURN COALESCE(v_inserted_count, 0);
END;
$$;

COMMENT ON FUNCTION public.notify_job_opportunity_professionals(uuid) IS 'Notifies approved, non-suspended, non-offline professionals matching a published open job category/skills or all_jobs preference.';

REVOKE EXECUTE ON FUNCTION public.notify_job_opportunity_professionals(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.notify_job_opportunity_professionals(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.notify_job_opportunity_professionals(uuid) TO authenticated;

-- 3. RPC: Admin broadcast announcement targeted to Customers, Professionals, or Both
CREATE OR REPLACE FUNCTION public.admin_send_announcement(
    p_audience text,
    p_title text,
    p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_audience text;
    v_clean_title text;
    v_clean_message text;
    v_announcement_id uuid;
    v_created_at timestamptz;
    v_recipient_count integer := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can send announcements.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());
    v_audience := LOWER(TRIM(COALESCE(p_audience, '')));
    v_clean_title := TRIM(COALESCE(p_title, ''));
    v_clean_message := TRIM(COALESCE(p_message, ''));

    IF v_audience NOT IN ('customers', 'professionals', 'both') THEN
        RAISE EXCEPTION 'Invalid audience: Audience must be customers, professionals, or both.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_title) < 3 OR length(v_clean_title) > 120 THEN
        RAISE EXCEPTION 'Invalid title: Title must be between 3 and 120 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_message) < 5 OR length(v_clean_message) > 1000 THEN
        RAISE EXCEPTION 'Invalid message: Message must be between 5 and 1000 characters.'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.admin_announcements (admin_id, audience, title, message, recipient_count)
    VALUES (v_admin_id, v_audience, v_clean_title, v_clean_message, 0)
    RETURNING id, created_at
    INTO v_announcement_id, v_created_at;

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    SELECT
        p.id,
        'admin_announcement',
        jsonb_build_object(
            'announcement_id', v_announcement_id,
            'title', v_clean_title,
            'message', v_clean_message,
            'audience', v_audience,
            'created_at', v_created_at
        ),
        v_created_at
    FROM public.profiles p
    WHERE p.role <> 'admin'
      AND COALESCE(p.is_suspended, false) = false
      AND (
          v_audience = 'both'
          OR (
              v_audience = 'professionals'
              AND EXISTS (
                  SELECT 1
                  FROM public.professional_profiles pp
                  WHERE pp.profile_id = p.id
                    AND pp.status = 'approved'
              )
          )
          OR (
              v_audience = 'customers'
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.professional_profiles pp
                  WHERE pp.profile_id = p.id
                    AND pp.status = 'approved'
              )
          )
      );

    GET DIAGNOSTICS v_recipient_count = ROW_COUNT;
    v_recipient_count := COALESCE(v_recipient_count, 0);

    UPDATE public.admin_announcements
    SET recipient_count = v_recipient_count
    WHERE id = v_announcement_id;

    PERFORM public.log_admin_action(
        'admin_announcement_sent',
        'announcement',
        v_announcement_id::text,
        jsonb_build_object(
            'audience', v_audience,
            'title', v_clean_title,
            'recipientCount', v_recipient_count
        )
    );

    RETURN jsonb_build_object(
        'id', v_announcement_id,
        'audience', v_audience,
        'title', v_clean_title,
        'message', v_clean_message,
        'recipientCount', v_recipient_count,
        'createdAt', v_created_at
    );
END;
$$;

COMMENT ON FUNCTION public.admin_send_announcement(text, text, text) IS 'Admin RPC to broadcast an announcement to active non-suspended customers, professionals, or both, inserting notifications and logging audit trail.';

REVOKE EXECUTE ON FUNCTION public.admin_send_announcement(text, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_send_announcement(text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_send_announcement(text, text, text) TO authenticated;
