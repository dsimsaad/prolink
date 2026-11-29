-- Migration: 021_offer_received_notification_rpc.sql
-- Purpose: Provide SECURITY DEFINER RPC to transition a job to 'Offers received' (if Open),
--          record job_events audit entry, and notify the customer ('offer_received') when a
--          professional submits an offer in Supabase fallback mode (without C# Core Engine).
-- Run order: 21 (run after migrations 001 through 020).

CREATE OR REPLACE FUNCTION public.notify_offer_received(
    p_offer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_row record;
    v_next_job_status text;
    v_prof_name text;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Caller must be authenticated.'
            USING ERRCODE = '42501';
    END IF;

    IF p_offer_id IS NULL THEN
        RAISE EXCEPTION 'Forbidden: Invalid offer identifier.'
            USING ERRCODE = '42501';
    END IF;

    SELECT
        o.id AS offer_id,
        o.job_id,
        o.professional_id,
        o.price,
        o.status AS offer_status,
        j.customer_id,
        j.title AS job_title,
        j.status AS job_status,
        p.full_name AS professional_name
    INTO v_row
    FROM public.offers o
    JOIN public.jobs j ON j.id = o.job_id
    LEFT JOIN public.profiles p ON p.id = o.professional_id
    WHERE o.id = p_offer_id
    LIMIT 1;

    IF v_row.offer_id IS NULL OR (v_row.professional_id <> v_user_id AND NOT public.is_admin()) THEN
        RAISE EXCEPTION 'Forbidden: Only the offering professional or an administrator can trigger this notification.'
            USING ERRCODE = '42501';
    END IF;

    IF v_row.offer_status <> 'pending' OR v_row.customer_id = v_row.professional_id THEN
        RETURN jsonb_build_object(
            'jobStatus', v_row.job_status,
            'notified', false
        );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.notifications n
        WHERE n.user_id = v_row.customer_id
          AND n.type = 'offer_received'
          AND n.payload->>'offer_id' = v_row.offer_id::text
    ) THEN
        RETURN jsonb_build_object(
            'jobStatus', v_row.job_status,
            'notified', false
        );
    END IF;

    IF v_row.job_status = 'Open' THEN
        UPDATE public.jobs
        SET status = 'Offers received',
            updated_at = now()
        WHERE id = v_row.job_id
          AND status = 'Open';
        v_next_job_status := 'Offers received';
    ELSE
        v_next_job_status := v_row.job_status;
    END IF;

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (
        v_row.job_id,
        v_row.job_status,
        v_next_job_status,
        v_row.professional_id,
        CASE
            WHEN v_row.job_status = 'Open' THEN 'First offer submitted by professional'
            ELSE 'Offer submitted by professional'
        END,
        now()
    );

    v_prof_name := COALESCE(NULLIF(TRIM(v_row.professional_name), ''), 'A professional');

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_row.customer_id,
        'offer_received',
        jsonb_build_object(
            'job_id', v_row.job_id,
            'offer_id', v_row.offer_id,
            'professional_id', v_row.professional_id,
            'professional_name', v_prof_name,
            'title', v_row.job_title,
            'price', v_row.price
        ),
        now()
    );

    RETURN jsonb_build_object(
        'jobStatus', v_next_job_status,
        'notified', true
    );
END;
$$;

COMMENT ON FUNCTION public.notify_offer_received(uuid) IS 'Transitions Open jobs to Offers received, logs job_events, and notifies the customer when a professional submits an offer.';

REVOKE EXECUTE ON FUNCTION public.notify_offer_received(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.notify_offer_received(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.notify_offer_received(uuid) TO authenticated;
