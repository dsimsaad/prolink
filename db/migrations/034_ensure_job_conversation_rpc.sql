-- ==============================================================================
-- Migration: 034_ensure_job_conversation_rpc.sql
-- Purpose: Backfill missing conversations for assigned/active jobs, add a
--          SECURITY DEFINER RPC `ensure_job_conversation(p_job_id)` so either
--          participant can safely open or create the 1-on-1 job chat thread,
--          and add a trigger that ensures a conversation row whenever a job
--          transitions to Assigned / In progress.
-- Run order: 34 (run after migration 033).
-- ==============================================================================

-- 1. Backfill any assigned/active/completed/disputed jobs missing a conversation
INSERT INTO public.conversations (job_id, customer_id, professional_id, created_at)
SELECT
    j.id,
    j.customer_id,
    j.assigned_professional_id,
    COALESCE(j.updated_at, j.created_at, now())
FROM public.jobs j
WHERE j.assigned_professional_id IS NOT NULL
  AND j.customer_id <> j.assigned_professional_id
  AND j.status IN ('Assigned', 'In progress', 'Completed', 'Disputed')
ON CONFLICT (job_id) DO NOTHING;

-- 2. RPC: ensure_job_conversation(p_job_id uuid) -> uuid
CREATE OR REPLACE FUNCTION public.ensure_job_conversation(
    p_job_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_job record;
    v_conv_id uuid;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to open job chat.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(p.is_suspended, false)
    INTO v_is_suspended
    FROM public.profiles p
    WHERE p.id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended or missing accounts cannot access chat.'
            USING ERRCODE = '42501';
    END IF;

    IF p_job_id IS NULL THEN
        RAISE EXCEPTION 'invalid_input: Job ID is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT j.id, j.customer_id, j.assigned_professional_id, j.status
    INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found: Job was not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_job.assigned_professional_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Chat is only available after a professional is assigned.'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_job.customer_id = v_job.assigned_professional_id THEN
        RAISE EXCEPTION 'invalid_input: Invalid conversation participants.'
            USING ERRCODE = '22023';
    END IF;

    IF v_job.customer_id <> v_user_id AND v_job.assigned_professional_id <> v_user_id THEN
        RAISE EXCEPTION 'not_participant: You are not a participant of this job.'
            USING ERRCODE = '42501';
    END IF;

    IF v_job.status NOT IN ('Assigned', 'In progress', 'Completed', 'Disputed') THEN
        RAISE EXCEPTION 'conversation_closed: Chat is unavailable while the job is %.', v_job.status
            USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.conversations (job_id, customer_id, professional_id)
    VALUES (v_job.id, v_job.customer_id, v_job.assigned_professional_id)
    ON CONFLICT (job_id) DO NOTHING;

    SELECT c.id
    INTO v_conv_id
    FROM public.conversations c
    WHERE c.job_id = v_job.id;

    RETURN v_conv_id;
END;
$$;

COMMENT ON FUNCTION public.ensure_job_conversation(uuid) IS
    'Ensures and returns the 1-on-1 conversation ID for an assigned, in-progress, completed, or disputed job for its customer or assigned professional.';

REVOKE EXECUTE ON FUNCTION public.ensure_job_conversation(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.ensure_job_conversation(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.ensure_job_conversation(uuid) TO authenticated;

-- 3. Trigger to auto-create conversation whenever a job becomes Assigned or In progress
CREATE OR REPLACE FUNCTION public.trg_fn_jobs_ensure_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.assigned_professional_id IS NOT NULL
       AND NEW.customer_id <> NEW.assigned_professional_id
       AND NEW.status IN ('Assigned', 'In progress') THEN
        INSERT INTO public.conversations (job_id, customer_id, professional_id)
        VALUES (NEW.id, NEW.customer_id, NEW.assigned_professional_id)
        ON CONFLICT (job_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_jobs_ensure_conversation ON public.jobs;
CREATE TRIGGER trg_jobs_ensure_conversation
    AFTER INSERT OR UPDATE OF status, assigned_professional_id ON public.jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_jobs_ensure_conversation();
