-- ==============================================================================
-- Migration: 045_timed_user_bans.sql
-- Purpose: Support timed user account bans (e.g. 2 hours, 1 day, 3 days, 1 week,
--          1 month, or permanent) via profiles.suspended_until, updated
--          admin_set_user_suspended RPC, and self-expiry cleanup RPC.
-- Run order: 45 (run after migrations 001 through 044).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS suspended_until timestamptz;

COMMENT ON COLUMN public.profiles.suspended_until IS
    'Timestamp when a temporary account suspension automatically expires. NULL means permanent while is_suspended = true.';

DROP FUNCTION IF EXISTS public.admin_set_user_suspended(uuid, boolean, text);
DROP FUNCTION IF EXISTS public.admin_set_user_suspended(uuid, boolean, text, timestamptz);

CREATE OR REPLACE FUNCTION public.admin_set_user_suspended(
    p_user_id uuid,
    p_suspended boolean,
    p_reason text DEFAULT NULL,
    p_suspended_until timestamptz DEFAULT NULL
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

    IF v_suspended = true AND p_suspended_until IS NOT NULL AND p_suspended_until <= now() THEN
        RAISE EXCEPTION 'Invalid duration: Suspension expiry must be in the future.'
            USING ERRCODE = '22023';
    END IF;

    IF v_suspended = true THEN
        UPDATE public.profiles
        SET is_suspended = true,
            suspended_reason = v_clean_reason,
            suspended_at = now(),
            suspended_until = p_suspended_until,
            updated_at = now()
        WHERE id = p_user_id;

        PERFORM public.log_admin_action(
            'user_suspended',
            'user',
            p_user_id::text,
            jsonb_build_object(
                'suspended', true,
                'reason', v_clean_reason,
                'suspended_until', p_suspended_until
            )
        );
    ELSE
        UPDATE public.profiles
        SET is_suspended = false,
            suspended_reason = NULL,
            suspended_at = NULL,
            suspended_until = NULL,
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
            'suspended_until', CASE WHEN v_suspended THEN p_suspended_until ELSE NULL END,
            'updated_at', now()
        ),
        now()
    );
END;
$$;

COMMENT ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text, timestamptz) IS
    'Admin RPC to suspend (temporarily via p_suspended_until or permanently) or unsuspend a user account, log the audit action, and notify the target user.';

REVOKE EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text, timestamptz) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_suspended(uuid, boolean, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_expired_self_suspension()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_rows int;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.profiles
    SET is_suspended = false,
        suspended_reason = NULL,
        suspended_at = NULL,
        suspended_until = NULL,
        updated_at = now()
    WHERE id = v_user_id
      AND is_suspended = true
      AND suspended_until IS NOT NULL
      AND suspended_until <= now();

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RETURN v_rows > 0;
END;
$$;

COMMENT ON FUNCTION public.clear_expired_self_suspension() IS
    'Clears the calling user''s suspension flag once profiles.suspended_until has elapsed.';

REVOKE EXECUTE ON FUNCTION public.clear_expired_self_suspension() FROM public;
REVOKE EXECUTE ON FUNCTION public.clear_expired_self_suspension() FROM anon;
GRANT EXECUTE ON FUNCTION public.clear_expired_self_suspension() TO authenticated;
