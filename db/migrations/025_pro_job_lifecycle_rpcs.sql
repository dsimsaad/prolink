-- ==============================================================================
-- Migration: 025_pro_job_lifecycle_rpcs.sql
-- Purpose: Add SECURITY DEFINER RPCs for assigned professional job lifecycle
--          actions (start work, mark work as done, dispute job) so the frontend
--          can seamlessly fall back to Supabase when the C# API server is
--          unavailable (e.g. localhost without dotnet or Vercel without API host).
-- Run order: 25 (run after migrations 001 through 024).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- 1. Start work: Assigned -> In progress
CREATE OR REPLACE FUNCTION public.pro_start_job(
    p_job_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_now timestamptz := now();
    v_work_started_at timestamptz;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended INTO v_suspended
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) OR NOT public.is_approved_professional(v_uid) THEN
        RAISE EXCEPTION 'not_approved' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_found: job not found or not assigned to you' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status <> 'Assigned' THEN
        RAISE EXCEPTION 'invalid_transition: Cannot start work on a job in status ''%''.', v_job.status USING ERRCODE = 'P0001';
    END IF;

    v_work_started_at := COALESCE(v_job.work_started_at, v_now);

    UPDATE public.jobs
    SET status = 'In progress',
        work_started_at = v_work_started_at,
        updated_at = v_now
    WHERE id = v_job.id;

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (
        v_job.id,
        'Assigned',
        'In progress',
        v_uid,
        'Professional started work',
        v_now
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_job.customer_id,
        'job_started',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'status', 'In progress'
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'id', v_job.id,
        'previous_status', v_job.status,
        'status', 'In progress',
        'work_started_at', v_work_started_at,
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pro_start_job(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_start_job(uuid) TO authenticated;

-- 2. Mark work as done (while In progress; awaits customer confirmation)
CREATE OR REPLACE FUNCTION public.pro_mark_job_done(
    p_job_id uuid,
    p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_clean_note text;
    v_event_note text;
    v_now timestamptz := now();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended INTO v_suspended
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) OR NOT public.is_approved_professional(v_uid) THEN
        RAISE EXCEPTION 'not_approved' USING ERRCODE = 'P0001';
    END IF;

    v_clean_note := NULLIF(btrim(COALESCE(p_note, '')), '');
    IF v_clean_note IS NOT NULL AND char_length(v_clean_note) > 500 THEN
        RAISE EXCEPTION 'invalid_input: Completion note cannot exceed 500 characters.' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_found: job not found or not assigned to you' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status <> 'In progress' THEN
        RAISE EXCEPTION 'invalid_transition: Cannot mark work as done when the job status is ''%''.', v_job.status USING ERRCODE = 'P0001';
    END IF;

    IF v_job.professional_marked_done_at IS NOT NULL THEN
        RAISE EXCEPTION 'already_marked_done: Work on this job has already been marked as done.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.jobs
    SET professional_marked_done_at = v_now,
        updated_at = v_now
    WHERE id = v_job.id;

    v_event_note := COALESCE(v_clean_note, 'Professional marked work as done');

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (
        v_job.id,
        'In progress',
        'In progress',
        v_uid,
        v_event_note,
        v_now
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_job.customer_id,
        'work_marked_done',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'status', 'In progress',
            'professional_marked_done_at', v_now
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'id', v_job.id,
        'status', 'In progress',
        'professional_marked_done_at', v_now,
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pro_mark_job_done(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_mark_job_done(uuid, text) TO authenticated;

-- 3. Dispute job: Assigned / In progress -> Disputed
CREATE OR REPLACE FUNCTION public.pro_dispute_job(
    p_job_id uuid,
    p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_clean_reason text;
    v_now timestamptz := now();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended INTO v_suspended
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) OR NOT public.is_approved_professional(v_uid) THEN
        RAISE EXCEPTION 'not_approved' USING ERRCODE = 'P0001';
    END IF;

    v_clean_reason := btrim(COALESCE(p_reason, ''));
    IF char_length(v_clean_reason) < 10 OR char_length(v_clean_reason) > 1000 THEN
        RAISE EXCEPTION 'invalid_input: Dispute reason must be between 10 and 1000 characters.' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_found: job not found or not assigned to you' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status NOT IN ('Assigned', 'In progress') THEN
        RAISE EXCEPTION 'invalid_transition: Cannot open a dispute when the job status is ''%''.', v_job.status USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.jobs
    SET status = 'Disputed',
        updated_at = v_now
    WHERE id = v_job.id;

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (
        v_job.id,
        v_job.status,
        'Disputed',
        v_uid,
        v_clean_reason,
        v_now
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_job.customer_id,
        'job_status_changed',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'status', 'Disputed'
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'id', v_job.id,
        'previous_status', v_job.status,
        'status', 'Disputed',
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pro_dispute_job(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_dispute_job(uuid, text) TO authenticated;
