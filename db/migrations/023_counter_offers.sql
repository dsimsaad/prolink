-- ==============================================================================
-- Migration: 023_counter_offers.sql
-- Purpose: Add customer counter-offer fields on public.offers and SECURITY DEFINER
--          RPCs for customers to send counter offers and professionals to accept
--          or decline them.
-- Run order: 23 (run after migrations 001 through 022).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- 1. Counter-offer columns on public.offers
ALTER TABLE public.offers
    ADD COLUMN IF NOT EXISTS counter_price numeric(10,2)
        CHECK (counter_price IS NULL OR counter_price > 0),
    ADD COLUMN IF NOT EXISTS counter_inspection_fee numeric(10,2)
        CHECK (counter_inspection_fee IS NULL OR counter_inspection_fee >= 0),
    ADD COLUMN IF NOT EXISTS counter_message text,
    ADD COLUMN IF NOT EXISTS counter_at timestamptz,
    ADD COLUMN IF NOT EXISTS counter_status text
        CHECK (counter_status IS NULL OR counter_status IN ('pending', 'accepted', 'declined'));

COMMENT ON COLUMN public.offers.counter_price IS 'Customer counter-offer price in PKR.';
COMMENT ON COLUMN public.offers.counter_inspection_fee IS 'Customer counter-offer inspection fee in PKR.';
COMMENT ON COLUMN public.offers.counter_message IS 'Optional note from the customer explaining the counter offer.';
COMMENT ON COLUMN public.offers.counter_at IS 'Timestamp when the customer sent or updated the counter offer.';
COMMENT ON COLUMN public.offers.counter_status IS 'State of the customer counter offer: pending, accepted, or declined.';

-- 2. RPC: Customer sends or updates a counter offer on a pending professional offer
CREATE OR REPLACE FUNCTION public.customer_counter_offer(
    p_offer_id uuid,
    p_counter_price numeric,
    p_counter_inspection_fee numeric DEFAULT NULL,
    p_counter_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_offer public.offers%ROWTYPE;
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_clean_msg text;
    v_fee numeric(10,2);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended INTO v_suspended
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) THEN
        RAISE EXCEPTION 'account_suspended' USING ERRCODE = 'P0001';
    END IF;

    IF p_counter_price IS NULL OR p_counter_price <= 0 OR p_counter_price > 10000000 THEN
        RAISE EXCEPTION 'invalid_input: counter price must be between 1 and 10000000' USING ERRCODE = 'P0001';
    END IF;

    IF p_counter_inspection_fee IS NOT NULL AND (p_counter_inspection_fee < 0 OR p_counter_inspection_fee > 100000) THEN
        RAISE EXCEPTION 'invalid_input: inspection fee must be between 0 and 100000' USING ERRCODE = 'P0001';
    END IF;

    v_clean_msg := NULLIF(btrim(COALESCE(p_counter_message, '')), '');
    IF v_clean_msg IS NOT NULL AND char_length(v_clean_msg) > 500 THEN
        RAISE EXCEPTION 'invalid_input: message cannot exceed 500 characters' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_offer
    FROM public.offers o
    WHERE o.id = p_offer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'offer_not_found' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = v_offer.job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.customer_id <> v_uid THEN
        RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status NOT IN ('Open', 'Offers received') THEN
        RAISE EXCEPTION 'job_closed' USING ERRCODE = 'P0001';
    END IF;

    IF v_offer.status <> 'pending' THEN
        RAISE EXCEPTION 'offer_not_pending' USING ERRCODE = 'P0001';
    END IF;

    v_fee := COALESCE(p_counter_inspection_fee, v_offer.inspection_fee);

    UPDATE public.offers
    SET counter_price = round(p_counter_price, 2),
        counter_inspection_fee = round(v_fee, 2),
        counter_message = v_clean_msg,
        counter_at = now(),
        counter_status = 'pending',
        updated_at = now()
    WHERE id = v_offer.id
    RETURNING * INTO v_offer;

    INSERT INTO public.notifications (user_id, type, payload)
    VALUES (
        v_offer.professional_id,
        'counter_offer',
        jsonb_build_object(
            'job_id', v_job.id,
            'offer_id', v_offer.id,
            'job_title', v_job.title,
            'counter_price', v_offer.counter_price
        )
    );

    RETURN jsonb_build_object(
        'offer_id', v_offer.id,
        'job_id', v_job.id,
        'counter_price', v_offer.counter_price,
        'counter_inspection_fee', v_offer.counter_inspection_fee,
        'counter_message', v_offer.counter_message,
        'counter_at', v_offer.counter_at,
        'counter_status', v_offer.counter_status
    );
END;
$$;

REVOKE ALL ON FUNCTION public.customer_counter_offer(uuid, numeric, numeric, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.customer_counter_offer(uuid, numeric, numeric, text) TO authenticated;

-- 3. RPC: Professional accepts or declines a customer counter offer
CREATE OR REPLACE FUNCTION public.pro_respond_counter_offer(
    p_offer_id uuid,
    p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_offer public.offers%ROWTYPE;
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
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

    SELECT * INTO v_offer
    FROM public.offers o
    WHERE o.id = p_offer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'offer_not_found' USING ERRCODE = 'P0001';
    END IF;

    IF v_offer.professional_id <> v_uid THEN
        RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001';
    END IF;

    IF v_offer.status <> 'pending'
       OR v_offer.counter_status IS DISTINCT FROM 'pending'
       OR v_offer.counter_price IS NULL THEN
        RAISE EXCEPTION 'no_pending_counter_offer' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = v_offer.job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.status NOT IN ('Open', 'Offers received') THEN
        RAISE EXCEPTION 'job_closed' USING ERRCODE = 'P0001';
    END IF;

    IF p_accept THEN
        UPDATE public.offers
        SET price = v_offer.counter_price,
            inspection_fee = COALESCE(v_offer.counter_inspection_fee, inspection_fee),
            counter_status = 'accepted',
            status = 'accepted',
            updated_at = v_now
        WHERE id = v_offer.id
        RETURNING * INTO v_offer;

        UPDATE public.offers
        SET status = 'rejected',
            updated_at = v_now
        WHERE job_id = v_job.id
          AND id <> v_offer.id
          AND status = 'pending';

        UPDATE public.jobs
        SET status = 'Assigned',
            assigned_professional_id = v_uid,
            updated_at = v_now
        WHERE id = v_job.id;

        INSERT INTO public.job_events (job_id, actor_id, from_status, to_status, note)
        VALUES (
            v_job.id,
            v_uid,
            v_job.status,
            'Assigned',
            'Professional accepted customer counter offer'
        );

        INSERT INTO public.conversations (job_id, customer_id, professional_id)
        VALUES (v_job.id, v_job.customer_id, v_uid)
        ON CONFLICT (job_id) DO NOTHING;

        INSERT INTO public.notifications (user_id, type, payload)
        VALUES (
            v_job.customer_id,
            'counter_offer_accepted',
            jsonb_build_object(
                'job_id', v_job.id,
                'offer_id', v_offer.id,
                'job_title', v_job.title,
                'agreed_price', v_offer.price
            )
        );

        RETURN jsonb_build_object(
            'accepted', true,
            'job_id', v_job.id,
            'offer_id', v_offer.id,
            'agreed_price', v_offer.price
        );
    ELSE
        UPDATE public.offers
        SET counter_status = 'declined',
            updated_at = v_now
        WHERE id = v_offer.id;

        INSERT INTO public.notifications (user_id, type, payload)
        VALUES (
            v_job.customer_id,
            'counter_offer_declined',
            jsonb_build_object(
                'job_id', v_job.id,
                'offer_id', v_offer.id,
                'job_title', v_job.title,
                'counter_price', v_offer.counter_price
            )
        );

        RETURN jsonb_build_object(
            'accepted', false,
            'job_id', v_job.id,
            'offer_id', v_offer.id
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.pro_respond_counter_offer(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_respond_counter_offer(uuid, boolean) TO authenticated;
