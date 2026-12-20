-- ==============================================================================
-- Migration: 046_customer_vouchers.sql
-- Purpose: Add customer_vouchers table, admin_issue_customer_voucher RPC, and
--          redeem_customer_voucher RPC so dispute rulings can award reusable
--          discount vouchers to customers instead of direct cash payouts.
-- Run order: 46 (run after migrations 001 through 045).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.customer_vouchers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code text NOT NULL UNIQUE,
    amount_pkr integer NOT NULL CHECK (amount_pkr > 0),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'expired')),
    reason text,
    source_job_id uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
    issued_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    redeemed_job_id uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
    redeemed_at timestamptz,
    expires_at timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_vouchers_customer_status
    ON public.customer_vouchers (customer_id, status, created_at DESC);

ALTER TABLE public.customer_vouchers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_vouchers_select_owner_or_admin ON public.customer_vouchers;
CREATE POLICY customer_vouchers_select_owner_or_admin
    ON public.customer_vouchers
    FOR SELECT
    TO authenticated
    USING (
        customer_id = (SELECT auth.uid())
        OR public.is_admin()
    );

COMMENT ON TABLE public.customer_vouchers IS
    'Discount vouchers issued to customers (e.g. from dispute resolutions) that can be redeemed when accepting a future job offer.';

-- ------------------------------------------------------------------------------
-- 1. Admin RPC: issue a voucher to a customer
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_issue_customer_voucher(
    p_customer_id uuid,
    p_amount_pkr integer,
    p_source_job_id uuid DEFAULT NULL,
    p_reason text DEFAULT NULL,
    p_expires_days integer DEFAULT 90
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_code text;
    v_clean_reason text;
    v_safe_days integer;
    v_voucher public.customer_vouchers%ROWTYPE;
    v_attempts integer := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can issue vouchers.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());

    IF p_customer_id IS NULL THEN
        RAISE EXCEPTION 'Invalid input: Customer ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_customer_id) THEN
        RAISE EXCEPTION 'Customer not found: No profile exists for user %.', p_customer_id
            USING ERRCODE = 'P0002';
    END IF;

    IF p_amount_pkr IS NULL OR p_amount_pkr < 1 OR p_amount_pkr > 500000 THEN
        RAISE EXCEPTION 'Invalid amount: Voucher amount must be between PKR 1 and PKR 500,000.'
            USING ERRCODE = '22023';
    END IF;

    v_safe_days := LEAST(GREATEST(COALESCE(p_expires_days, 90), 1), 365);
    v_clean_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');

    LOOP
        v_attempts := v_attempts + 1;
        v_code := 'PL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
        BEGIN
            INSERT INTO public.customer_vouchers (
                customer_id,
                code,
                amount_pkr,
                status,
                reason,
                source_job_id,
                issued_by,
                expires_at
            )
            VALUES (
                p_customer_id,
                v_code,
                p_amount_pkr,
                'active',
                v_clean_reason,
                p_source_job_id,
                v_admin_id,
                now() + make_interval(days => v_safe_days)
            )
            RETURNING * INTO v_voucher;
            EXIT;
        EXCEPTION
            WHEN unique_violation THEN
                IF v_attempts >= 5 THEN
                    RAISE;
                END IF;
        END;
    END LOOP;

    PERFORM public.log_admin_action(
        'voucher_issued',
        'user',
        p_customer_id::text,
        jsonb_build_object(
            'voucher_id', v_voucher.id,
            'code', v_voucher.code,
            'amount_pkr', v_voucher.amount_pkr,
            'source_job_id', p_source_job_id,
            'reason', v_clean_reason
        )
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        p_customer_id,
        'voucher_issued',
        jsonb_build_object(
            'voucher_id', v_voucher.id,
            'code', v_voucher.code,
            'amount_pkr', v_voucher.amount_pkr,
            'job_id', p_source_job_id,
            'reason', v_clean_reason,
            'target_role', 'customer'
        ),
        now()
    );

    RETURN to_jsonb(v_voucher);
END;
$$;

COMMENT ON FUNCTION public.admin_issue_customer_voucher(uuid, integer, uuid, text, integer) IS
    'Admin RPC to issue a reusable PKR discount voucher to a customer, write an audit log entry, and notify the customer.';

REVOKE EXECUTE ON FUNCTION public.admin_issue_customer_voucher(uuid, integer, uuid, text, integer) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_issue_customer_voucher(uuid, integer, uuid, text, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_issue_customer_voucher(uuid, integer, uuid, text, integer) TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Customer RPC: redeem an active voucher on one of their own jobs
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_customer_voucher(
    p_voucher_id uuid,
    p_job_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_voucher public.customer_vouchers%ROWTYPE;
    v_job record;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Sign in to redeem a voucher.'
            USING ERRCODE = '42501';
    END IF;

    IF p_voucher_id IS NULL OR p_job_id IS NULL THEN
        RAISE EXCEPTION 'Invalid input: Voucher ID and Job ID are required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_voucher
    FROM public.customer_vouchers
    WHERE id = p_voucher_id
    FOR UPDATE;

    IF NOT FOUND OR v_voucher.customer_id <> v_user_id THEN
        RAISE EXCEPTION 'Not found: Voucher does not exist for your account.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_voucher.status <> 'active' THEN
        RAISE EXCEPTION 'Voucher unavailable: This voucher has already been used or expired.'
            USING ERRCODE = '22023';
    END IF;

    IF v_voucher.expires_at <= now() THEN
        UPDATE public.customer_vouchers
        SET status = 'expired'
        WHERE id = p_voucher_id;
        RAISE EXCEPTION 'Voucher expired: This voucher is no longer valid.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, customer_id, status
    INTO v_job
    FROM public.jobs
    WHERE id = p_job_id;

    IF NOT FOUND OR v_job.customer_id <> v_user_id THEN
        RAISE EXCEPTION 'Not found: Target job does not belong to your account.'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.customer_vouchers
    SET status = 'redeemed',
        redeemed_job_id = p_job_id,
        redeemed_at = now()
    WHERE id = p_voucher_id
    RETURNING * INTO v_voucher;

    INSERT INTO public.job_events (
        job_id,
        from_status,
        to_status,
        actor_id,
        note
    )
    VALUES (
        p_job_id,
        v_job.status,
        v_job.status,
        v_user_id,
        format('Voucher %s applied (-PKR %s)', v_voucher.code, v_voucher.amount_pkr)
    );

    RETURN to_jsonb(v_voucher);
END;
$$;

COMMENT ON FUNCTION public.redeem_customer_voucher(uuid, uuid) IS
    'Marks an active, unexpired customer voucher as redeemed on one of the caller''s jobs and logs a job event.';

REVOKE EXECUTE ON FUNCTION public.redeem_customer_voucher(uuid, uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.redeem_customer_voucher(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.redeem_customer_voucher(uuid, uuid) TO authenticated;
