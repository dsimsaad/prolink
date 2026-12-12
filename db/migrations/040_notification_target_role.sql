-- ==============================================================================
-- Migration: 040_notification_target_role.sql
-- Purpose: Enforce strict role-based separation for notifications between
--          Customer ("Hire") and Professional ("Work") workspaces on dual-role
--          accounts.
--          - Adds target_role ('customer' | 'professional') to public.notifications
--          - Backfills existing notifications accurately by type / job / conversation
--          - Adds a BEFORE INSERT trigger to resolve target_role automatically
--            when legacy triggers/functions omit target_role
--          - Updates mark_all_notifications_read & mark_notification_read RPCs
--            to support optional p_target_role scoping
-- Run order: 40 (run after 039_disable_review_received_notifications.sql)
-- ==============================================================================

-- 1. Add target_role column (nullable during backfill)
ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS target_role text;

-- 2. Helper function to infer target_role for a notification row
CREATE OR REPLACE FUNCTION public.resolve_notification_target_role(
    p_user_id uuid,
    p_type text,
    p_payload jsonb
)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_explicit text;
    v_conv_id uuid;
    v_job_id uuid;
    v_is_pro boolean;
    v_is_cust boolean;
BEGIN
    v_explicit := lower(trim(COALESCE(p_payload->>'target_role', p_payload->>'recipient_role', '')));
    IF v_explicit IN ('customer', 'professional') THEN
        RETURN v_explicit;
    END IF;

    IF p_type IN (
        'new_job_match',
        'direct_job_request',
        'offer_accepted',
        'offer_rejected',
        'counter_offer',
        'professional_application_reviewed',
        'application_reviewed',
        'review_received'
    ) THEN
        RETURN 'professional';
    END IF;

    IF p_type IN (
        'offer_received',
        'job_started',
        'work_marked_done',
        'counter_offer_accepted',
        'counter_offer_declined'
    ) THEN
        RETURN 'customer';
    END IF;

    IF p_type = 'new_message' AND (p_payload->>'conversation_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_conv_id := (p_payload->>'conversation_id')::uuid;
        SELECT (c.professional_id = p_user_id) INTO v_is_pro
        FROM public.conversations c
        WHERE c.id = v_conv_id;
        IF v_is_pro IS TRUE THEN
            RETURN 'professional';
        END IF;
        RETURN 'customer';
    END IF;

    IF p_type IN ('job_status_changed', 'job_force_cancelled', 'dispute_resolved')
       AND COALESCE(p_payload->>'job_id', p_payload->>'jobId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_job_id := COALESCE(p_payload->>'job_id', p_payload->>'jobId')::uuid;
        SELECT (j.customer_id = p_user_id) INTO v_is_cust
        FROM public.jobs j
        WHERE j.id = v_job_id;
        IF v_is_cust IS TRUE THEN
            RETURN 'customer';
        END IF;
        IF v_is_cust IS FALSE THEN
            RETURN 'professional';
        END IF;
    END IF;

    IF p_type = 'admin_announcement' AND lower(COALESCE(p_payload->>'audience', '')) = 'professionals' THEN
        RETURN 'professional';
    END IF;

    RETURN 'customer';
END;
$$;

-- 3. Backfill existing rows
UPDATE public.notifications n
SET target_role = public.resolve_notification_target_role(n.user_id, n.type, n.payload)
WHERE n.target_role IS NULL
   OR n.target_role NOT IN ('customer', 'professional');

-- 4. Enforce constraint & NOT NULL
ALTER TABLE public.notifications
    ALTER COLUMN target_role SET NOT NULL;

ALTER TABLE public.notifications
    DROP CONSTRAINT IF EXISTS chk_notifications_target_role;

ALTER TABLE public.notifications
    ADD CONSTRAINT chk_notifications_target_role
    CHECK (target_role IN ('customer', 'professional'));

-- 5. BEFORE INSERT trigger so legacy SQL functions/triggers that omit target_role
--    still populate target_role accurately without losing explicit caller values.
CREATE OR REPLACE FUNCTION public.trg_fn_notifications_set_target_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.target_role IS NULL OR NEW.target_role NOT IN ('customer', 'professional') THEN
        NEW.target_role := public.resolve_notification_target_role(NEW.user_id, NEW.type, NEW.payload);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notifications_set_target_role ON public.notifications;
CREATE TRIGGER trg_notifications_set_target_role
    BEFORE INSERT ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_notifications_set_target_role();

-- 6. Role-scoped indexes for O(unread) bell counts and role-filtered feeds
CREATE INDEX IF NOT EXISTS idx_notifications_user_role_unread
    ON public.notifications (user_id, target_role)
    WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_role_created_desc
    ON public.notifications (user_id, target_role, created_at DESC);

-- 7. Update mark_notification_read & mark_all_notifications_read RPCs to accept optional p_target_role
CREATE OR REPLACE FUNCTION public.mark_notification_read(
    p_notification_id uuid,
    p_target_role text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := (SELECT auth.uid());
    v_role text := NULLIF(lower(trim(COALESCE(p_target_role, ''))), '');
    v_updated integer := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.notifications
    SET read_at = now()
    WHERE id = p_notification_id
      AND user_id = v_uid
      AND read_at IS NULL
      AND (v_role IS NULL OR target_role = v_role);

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated > 0;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_notification_read(uuid, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_notification_read(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_notification_read(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read(
    p_target_role text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := (SELECT auth.uid());
    v_role text := NULLIF(lower(trim(COALESCE(p_target_role, ''))), '');
    v_updated integer := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN 0;
    END IF;

    UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = v_uid
      AND read_at IS NULL
      AND (v_role IS NULL OR target_role = v_role);

    GET DIAGNOSTICS v_updated = ROW_COUNT;
    RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_all_notifications_read(text) FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_all_notifications_read(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_read(text) TO authenticated;
