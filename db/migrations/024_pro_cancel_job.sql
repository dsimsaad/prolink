-- ==============================================================================
-- Migration: 024_pro_cancel_job.sql
-- Purpose: Allow the assigned professional to cancel an Assigned or In progress
--          job with a required reason via a SECURITY DEFINER RPC.
-- Run order: 24 (run after migrations 001 through 023).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.pro_cancel_job(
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
    IF char_length(v_clean_reason) < 5 OR char_length(v_clean_reason) > 500 THEN
        RAISE EXCEPTION 'invalid_input: cancellation reason must be between 5 and 500 characters' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status NOT IN ('Assigned', 'In progress') THEN
        RAISE EXCEPTION 'invalid_transition: cannot cancel a job in status %', v_job.status USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.jobs
    SET status = 'Cancelled',
        updated_at = v_now
    WHERE id = v_job.id;

    INSERT INTO public.job_events (job_id, actor_id, from_status, to_status, note)
    VALUES (
        v_job.id,
        v_uid,
        v_job.status,
        'Cancelled',
        v_clean_reason
    );

    INSERT INTO public.notifications (user_id, type, payload)
    VALUES (
        v_job.customer_id,
        'job_cancelled',
        jsonb_build_object(
            'job_id', v_job.id,
            'job_title', v_job.title,
            'reason', v_clean_reason,
            'cancelled_by', 'professional'
        )
    );

    RETURN jsonb_build_object(
        'id', v_job.id,
        'previous_status', v_job.status,
        'status', 'Cancelled',
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pro_cancel_job(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_cancel_job(uuid, text) TO authenticated;
