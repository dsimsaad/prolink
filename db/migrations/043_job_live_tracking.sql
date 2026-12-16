-- ==============================================================================
-- Migration: 043_job_live_tracking.sql
-- Purpose: Live road-route and real-time location tracking for accepted jobs.
--          Allows the assigned professional to publish live position, trail,
--          and route progress while allowing the customer (and admins) to
--          observe distance remaining, ETA, and path traveled so far.
-- Run order: 43 (run after 015_maps_and_locations.sql through 042_live_support_chat.sql).
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- 1. Live tracking table (one row per active/tracked job)
CREATE TABLE IF NOT EXISTS public.job_live_tracking (
    job_id uuid PRIMARY KEY REFERENCES public.jobs(id) ON DELETE CASCADE,
    professional_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    start_lat numeric(9,6) NOT NULL,
    start_lng numeric(9,6) NOT NULL,
    current_lat numeric(9,6) NOT NULL,
    current_lng numeric(9,6) NOT NULL,
    heading numeric(6,2),
    speed_mps numeric(8,2),
    accuracy_m numeric(8,2),
    distance_traveled_m integer NOT NULL DEFAULT 0 CHECK (distance_traveled_m >= 0),
    distance_remaining_m integer CHECK (distance_remaining_m IS NULL OR distance_remaining_m >= 0),
    eta_minutes integer CHECK (eta_minutes IS NULL OR eta_minutes >= 0),
    trail jsonb NOT NULL DEFAULT '[]'::jsonb,
    route_geometry jsonb,
    is_active boolean NOT NULL DEFAULT true,
    started_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.job_live_tracking IS
    'Live professional route and movement tracking per assigned job, visible to the job customer, assigned professional, and admins.';

CREATE INDEX IF NOT EXISTS idx_job_live_tracking_pro_active
    ON public.job_live_tracking (professional_id)
    WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_job_live_tracking_updated_at ON public.job_live_tracking;
CREATE TRIGGER trg_job_live_tracking_updated_at
    BEFORE UPDATE ON public.job_live_tracking
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- 2. Enable RLS with strict participant & role policies
ALTER TABLE public.job_live_tracking ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "job_live_tracking_select_authorized" ON public.job_live_tracking;
CREATE POLICY "job_live_tracking_select_authorized"
    ON public.job_live_tracking
    FOR SELECT
    TO authenticated
    USING (public.can_see_job_location(job_id));

DROP POLICY IF EXISTS "job_live_tracking_insert_assigned_pro" ON public.job_live_tracking;
CREATE POLICY "job_live_tracking_insert_assigned_pro"
    ON public.job_live_tracking
    FOR INSERT
    TO authenticated
    WITH CHECK (
        professional_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = job_id
              AND j.assigned_professional_id = (SELECT auth.uid())
              AND j.status IN ('Assigned', 'In progress')
        )
    );

DROP POLICY IF EXISTS "job_live_tracking_update_assigned_pro" ON public.job_live_tracking;
CREATE POLICY "job_live_tracking_update_assigned_pro"
    ON public.job_live_tracking
    FOR UPDATE
    TO authenticated
    USING (
        professional_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = job_id
              AND j.assigned_professional_id = (SELECT auth.uid())
              AND j.status IN ('Assigned', 'In progress')
        )
    )
    WITH CHECK (
        professional_id = (SELECT auth.uid())
        AND EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = job_id
              AND j.assigned_professional_id = (SELECT auth.uid())
              AND j.status IN ('Assigned', 'In progress')
        )
    );

-- 3. Add to supabase_realtime publication if available
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
    ) AND NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'job_live_tracking'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.job_live_tracking;
    END IF;
END;
$$;

-- 4. SECURITY DEFINER RPCs for safe atomic upserts & stop transitions
CREATE OR REPLACE FUNCTION public.upsert_job_live_location(
    p_job_id uuid,
    p_lat numeric,
    p_lng numeric,
    p_heading numeric DEFAULT NULL,
    p_speed_mps numeric DEFAULT NULL,
    p_accuracy_m numeric DEFAULT NULL,
    p_distance_traveled_m integer DEFAULT 0,
    p_distance_remaining_m integer DEFAULT NULL,
    p_eta_minutes integer DEFAULT NULL,
    p_trail jsonb DEFAULT NULL,
    p_route_geometry jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_job record;
    v_capped_trail jsonb;
    v_row public.job_live_tracking;
BEGIN
    IF v_uid IS NULL OR p_job_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    IF p_lat IS NULL OR p_lng IS NULL OR p_lat < -90 OR p_lat > 90 OR p_lng < -180 OR p_lng > 180 THEN
        RAISE EXCEPTION 'Invalid coordinates' USING ERRCODE = '22023';
    END IF;

    SELECT id, assigned_professional_id, status
    INTO v_job
    FROM public.jobs
    WHERE id = p_job_id;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'Unauthorized: only the assigned professional can publish live tracking.'
            USING ERRCODE = '42501';
    END IF;

    IF v_job.status NOT IN ('Assigned', 'In progress') THEN
        RAISE EXCEPTION 'Live tracking is only available for Assigned or In progress jobs.'
            USING ERRCODE = '22023';
    END IF;

    IF p_trail IS NOT NULL AND jsonb_typeof(p_trail) = 'array' THEN
        IF jsonb_array_length(p_trail) > 250 THEN
            SELECT jsonb_agg(elem)
            INTO v_capped_trail
            FROM (
                SELECT elem
                FROM jsonb_array_elements(p_trail) WITH ORDINALITY AS t(elem, ord)
                WHERE ord = 1 OR ord > jsonb_array_length(p_trail) - 249
                ORDER BY ord
            ) s;
        ELSE
            v_capped_trail := p_trail;
        END IF;
    ELSE
        v_capped_trail := jsonb_build_array(jsonb_build_array(p_lat, p_lng));
    END IF;

    INSERT INTO public.job_live_tracking (
        job_id,
        professional_id,
        start_lat,
        start_lng,
        current_lat,
        current_lng,
        heading,
        speed_mps,
        accuracy_m,
        distance_traveled_m,
        distance_remaining_m,
        eta_minutes,
        trail,
        route_geometry,
        is_active
    )
    VALUES (
        p_job_id,
        v_uid,
        p_lat,
        p_lng,
        p_lat,
        p_lng,
        p_heading,
        p_speed_mps,
        p_accuracy_m,
        GREATEST(0, COALESCE(p_distance_traveled_m, 0)),
        CASE WHEN p_distance_remaining_m IS NULL THEN NULL ELSE GREATEST(0, p_distance_remaining_m) END,
        CASE WHEN p_eta_minutes IS NULL THEN NULL ELSE GREATEST(0, p_eta_minutes) END,
        v_capped_trail,
        p_route_geometry,
        true
    )
    ON CONFLICT (job_id) DO UPDATE SET
        professional_id = EXCLUDED.professional_id,
        current_lat = EXCLUDED.current_lat,
        current_lng = EXCLUDED.current_lng,
        heading = EXCLUDED.heading,
        speed_mps = EXCLUDED.speed_mps,
        accuracy_m = EXCLUDED.accuracy_m,
        distance_traveled_m = EXCLUDED.distance_traveled_m,
        distance_remaining_m = EXCLUDED.distance_remaining_m,
        eta_minutes = EXCLUDED.eta_minutes,
        trail = CASE
            WHEN p_trail IS NOT NULL AND jsonb_typeof(p_trail) = 'array' THEN EXCLUDED.trail
            ELSE public.job_live_tracking.trail
        END,
        route_geometry = COALESCE(EXCLUDED.route_geometry, public.job_live_tracking.route_geometry),
        is_active = true,
        updated_at = now()
    RETURNING * INTO v_row;

    RETURN to_jsonb(v_row);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.upsert_job_live_location(uuid, numeric, numeric, numeric, numeric, numeric, integer, integer, integer, jsonb, jsonb) FROM public;
REVOKE EXECUTE ON FUNCTION public.upsert_job_live_location(uuid, numeric, numeric, numeric, numeric, numeric, integer, integer, integer, jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.upsert_job_live_location(uuid, numeric, numeric, numeric, numeric, numeric, integer, integer, integer, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.stop_job_live_tracking(p_job_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
BEGIN
    IF v_uid IS NULL OR p_job_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    UPDATE public.job_live_tracking
    SET is_active = false,
        updated_at = now()
    WHERE job_id = p_job_id
      AND professional_id = v_uid;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.stop_job_live_tracking(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.stop_job_live_tracking(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.stop_job_live_tracking(uuid) TO authenticated;
