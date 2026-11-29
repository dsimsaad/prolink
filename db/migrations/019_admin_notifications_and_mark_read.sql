-- Migration: 019_admin_notifications_and_mark_read.sql
-- Purpose: Ensure every admin action affecting Customers or Professionals creates a notification
--          in public.notifications, and provide atomic SECURITY DEFINER RPCs for marking
--          individual or all unread notifications as read.
-- Run order: 19 (run after migrations 001 through 018).

-- 1. Update admin_set_user_suspended to also insert an account_suspension_updated notification
DROP FUNCTION IF EXISTS public.admin_set_user_suspended(uuid, boolean, text);
CREATE OR REPLACE FUNCTION public.admin_set_user_suspended(
    p_user_id uuid,
    p_suspended boolean,
    p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_target_role text;
    v_clean_reason text;
    v_suspended boolean;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can suspend or unsuspend users.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'Invalid target: User ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF p_user_id = v_admin_id THEN
        RAISE EXCEPTION 'Invalid target: Administrators cannot suspend or unsuspend themselves.'
            USING ERRCODE = '42501';
    END IF;

    SELECT role INTO v_target_role
    FROM public.profiles
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found: No profile exists for user %.', p_user_id
            USING ERRCODE = 'P0002';
    END IF;

    IF v_target_role = 'admin' THEN
        RAISE EXCEPTION 'Invalid target: Administrators cannot suspend another administrator.'
            USING ERRCODE = '42501';
    END IF;

    v_suspended := COALESCE(p_suspended, false);
    v_clean_reason := TRIM(COALESCE(p_reason, ''));
    IF v_suspended = true AND v_clean_reason = '' THEN
        RAISE EXCEPTION 'Reason required: A non-empty reason is required when suspending a user.'
            USING ERRCODE = '22023';
    END IF;

    IF v_suspended = true THEN
        UPDATE public.profiles
        SET is_suspended = true,
            suspended_reason = v_clean_reason,
            suspended_at = now(),
            updated_at = now()
        WHERE id = p_user_id;

        PERFORM public.log_admin_action(
            'user_suspended',
            'user',
            p_user_id::text,
            jsonb_build_object('suspended', true, 'reason', v_clean_reason)
        );
    ELSE
        UPDATE public.profiles
        SET is_suspended = false,
            suspended_reason = NULL,
            suspended_at = NULL,
            updated_at = now()
        WHERE id = p_user_id;

        PERFORM public.log_admin_action(
            'user_unsuspended',
            'user',
            p_user_id::text,
            jsonb_build_object('suspended', false, 'reason', NULLIF(v_clean_reason, ''))
        );
    END IF;

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        p_user_id,
        'account_suspension_updated',
        jsonb_build_object(
            'suspended', v_suspended,
            'reason', NULLIF(v_clean_reason, ''),
            'updated_at', now()
        ),
        now()
    );
END;
$$;

COMMENT ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text) IS 'Admin RPC to suspend or unsuspend a user account, log the audit action, and notify the target user.';

REVOKE EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text) TO authenticated;

-- 2. Update admin_resolve_report to notify the report submitter when status changes
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
    p_report_id uuid,
    p_status text,
    p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_clean_status text;
    v_clean_note text;
    v_reporter_id uuid;
    v_report_reason text;
    v_target_job_id uuid;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can resolve reports.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());
    v_clean_status := LOWER(TRIM(COALESCE(p_status, '')));
    v_clean_note := TRIM(COALESCE(p_note, ''));

    IF v_clean_status NOT IN ('reviewing', 'resolved', 'dismissed') THEN
        RAISE EXCEPTION 'Invalid report status: Status must be reviewing, resolved, or dismissed.'
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_status IN ('resolved', 'dismissed') AND v_clean_note = '' THEN
        RAISE EXCEPTION 'Resolution note required: A note is required when resolving or dismissing a report.'
            USING ERRCODE = '22023';
    END IF;

    IF p_report_id IS NULL THEN
        RAISE EXCEPTION 'Report not found: Report ID is required.'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT reporter_id, reason, target_job_id
    INTO v_reporter_id, v_report_reason, v_target_job_id
    FROM public.reports
    WHERE id = p_report_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Report not found: No report exists with id %.', p_report_id
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.reports
    SET status = v_clean_status,
        resolution_note = COALESCE(NULLIF(v_clean_note, ''), resolution_note),
        resolved_by = v_admin_id,
        resolved_at = CASE
            WHEN v_clean_status IN ('resolved', 'dismissed') THEN now()
            ELSE resolved_at
        END
    WHERE id = p_report_id;

    PERFORM public.log_admin_action(
        'report_' || v_clean_status,
        'report',
        p_report_id::text,
        jsonb_build_object('status', v_clean_status, 'note', NULLIF(v_clean_note, ''))
    );

    IF v_reporter_id IS NOT NULL AND v_reporter_id <> v_admin_id THEN
        INSERT INTO public.notifications (user_id, type, payload, created_at)
        VALUES (
            v_reporter_id,
            'report_updated',
            jsonb_build_object(
                'report_id', p_report_id,
                'status', v_clean_status,
                'reason', v_report_reason,
                'note', NULLIF(v_clean_note, ''),
                'job_id', v_target_job_id,
                'updated_at', now()
            ),
            now()
        );
    END IF;
END;
$$;

COMMENT ON FUNCTION public.admin_resolve_report(uuid, text, text) IS 'Admin RPC to update or resolve a moderation report, record audit log, and notify the reporter.';

REVOKE EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(uuid, text, text) TO authenticated;

-- 3. Admin RPC for force-cancelling a job or resolving a dispute with atomic notifications
CREATE OR REPLACE FUNCTION public.admin_transition_job_with_notifications(
    p_job_id uuid,
    p_to_status text,
    p_note text,
    p_audit_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_to_status text;
    v_clean_note text;
    v_audit_action text;
    v_job record;
    v_details jsonb;
    v_notif_type text;
    v_notif_payload jsonb;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can perform job moderation transitions.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());
    v_to_status := TRIM(COALESCE(p_to_status, ''));
    v_clean_note := TRIM(COALESCE(p_note, ''));
    v_audit_action := LOWER(TRIM(COALESCE(p_audit_action, '')));

    IF p_job_id IS NULL THEN
        RAISE EXCEPTION 'Invalid job: Job ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_note) < 10 OR length(v_clean_note) > 500 THEN
        RAISE EXCEPTION 'Invalid note: Reason or resolution note must be between 10 and 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, title, status, customer_id, assigned_professional_id
    INTO v_job
    FROM public.jobs
    WHERE id = p_job_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Job not found: No job exists with id %.', p_job_id
            USING ERRCODE = 'P0002';
    END IF;

    IF v_audit_action = 'job_force_cancelled' THEN
        IF v_job.status NOT IN ('Draft', 'Open', 'Offers received', 'Assigned', 'In progress')
           OR v_to_status <> 'Cancelled' THEN
            RAISE EXCEPTION 'Invalid transition: Cannot force-cancel job from status %.', v_job.status
                USING ERRCODE = '22023';
        END IF;

        v_details := jsonb_build_object(
            'fromStatus', v_job.status,
            'toStatus', v_to_status,
            'reason', v_clean_note
        );
        v_notif_type := 'job_force_cancelled';
        v_notif_payload := jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'from_status', v_job.status,
            'status', v_to_status,
            'reason', v_clean_note,
            'note', v_clean_note
        );
    ELSIF v_audit_action IN ('dispute_resolved_completed', 'dispute_resolved_cancelled') THEN
        IF v_job.status <> 'Disputed'
           OR (v_audit_action = 'dispute_resolved_completed' AND v_to_status <> 'Completed')
           OR (v_audit_action = 'dispute_resolved_cancelled' AND v_to_status <> 'Cancelled') THEN
            RAISE EXCEPTION 'Invalid transition: Cannot resolve dispute from status % to %.', v_job.status, v_to_status
                USING ERRCODE = '22023';
        END IF;

        v_details := jsonb_build_object(
            'fromStatus', v_job.status,
            'toStatus', v_to_status,
            'outcome', LOWER(v_to_status),
            'note', v_clean_note
        );
        v_notif_type := 'dispute_resolved';
        v_notif_payload := jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'from_status', v_job.status,
            'status', v_to_status,
            'outcome', LOWER(v_to_status),
            'note', v_clean_note
        );
    ELSE
        RAISE EXCEPTION 'Invalid audit action: %.', v_audit_action
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.jobs
    SET status = v_to_status,
        updated_at = now()
    WHERE id = v_job.id;

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (v_job.id, v_job.status, v_to_status, v_admin_id, v_clean_note, now());

    PERFORM public.log_admin_action(
        v_audit_action,
        'job',
        v_job.id::text,
        v_details
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (v_job.customer_id, v_notif_type, v_notif_payload, now());

    IF v_job.assigned_professional_id IS NOT NULL
       AND v_job.assigned_professional_id <> v_job.customer_id THEN
        INSERT INTO public.notifications (user_id, type, payload, created_at)
        VALUES (v_job.assigned_professional_id, v_notif_type, v_notif_payload, now());
    END IF;

    RETURN jsonb_build_object(
        'jobId', v_job.id,
        'previousStatus', v_job.status,
        'newStatus', v_to_status
    );
END;
$$;

COMMENT ON FUNCTION public.admin_transition_job_with_notifications(uuid, text, text, text) IS 'Admin RPC for force-cancelling a job or resolving a dispute with atomic job_events, admin_actions, and participant notifications.';

REVOKE EXECUTE ON FUNCTION public.admin_transition_job_with_notifications(uuid, text, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_transition_job_with_notifications(uuid, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_transition_job_with_notifications(uuid, text, text, text) TO authenticated;

-- 4. RPC: Mark all unread notifications for the authenticated caller as read
CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_updated_count integer;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Authentication is required.'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_user_id
      AND read_at IS NULL;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    RETURN v_updated_count;
END;
$$;

COMMENT ON FUNCTION public.mark_all_notifications_read() IS 'Marks all unread notifications belonging to the authenticated caller as read and returns the updated row count.';

REVOKE EXECUTE ON FUNCTION public.mark_all_notifications_read() FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_all_notifications_read() FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read() TO authenticated;

-- 5. RPC: Mark a single notification belonging to the authenticated caller as read
CREATE OR REPLACE FUNCTION public.mark_notification_read(
    p_notification_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_updated_count integer;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Authentication is required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_notification_id IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.notifications
    SET read_at = now()
    WHERE id = p_notification_id
      AND user_id = v_user_id
      AND read_at IS NULL;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    RETURN v_updated_count > 0;
END;
$$;

COMMENT ON FUNCTION public.mark_notification_read(uuid) IS 'Marks a single unread notification belonging to the authenticated caller as read.';

REVOKE EXECUTE ON FUNCTION public.mark_notification_read(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_notification_read(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid) TO authenticated;
