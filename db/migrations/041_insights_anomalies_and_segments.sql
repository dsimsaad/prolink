-- Migration: 041_insights_anomalies_and_segments.sql
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR
-- Purpose: Store explainable unusual-activity flags for admin review and latest
--          aggregate insight snapshots (area market segments).
-- Run order: 41 (run after 040_notification_target_role.sql)

-- 1. Table: public.anomaly_flags
CREATE TABLE IF NOT EXISTS public.anomaly_flags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id uuid,
    entity_type text NOT NULL CHECK (entity_type IN ('job', 'offer', 'user')),
    entity_id uuid NOT NULL,
    rule text NOT NULL,
    score numeric(4,3) NOT NULL CHECK (score >= 0 AND score <= 1),
    reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
    provenance text NOT NULL DEFAULT 'live' CHECK (provenance IN ('live', 'synthetic', 'pilot', 'mixed')),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'confirmed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at timestamptz,
    review_note text,
    CONSTRAINT uq_anomaly_flags_entity_rule UNIQUE (entity_type, entity_id, rule)
);

CREATE INDEX IF NOT EXISTS idx_anomaly_flags_status_created_desc
    ON public.anomaly_flags (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_anomaly_flags_entity
    ON public.anomaly_flags (entity_type, entity_id);

ALTER TABLE public.anomaly_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS anomaly_flags_select_admin ON public.anomaly_flags;
CREATE POLICY anomaly_flags_select_admin
    ON public.anomaly_flags
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));

-- 2. RPC: admin_review_anomaly_flag(p_id, p_status, p_note)
CREATE OR REPLACE FUNCTION public.admin_review_anomaly_flag(
    p_id uuid,
    p_status text,
    p_note text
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
    v_flag record;
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can review anomaly flags.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());
    v_clean_status := lower(trim(COALESCE(p_status, '')));
    v_clean_note := trim(COALESCE(p_note, ''));

    IF p_id IS NULL THEN
        RAISE EXCEPTION 'Invalid flag: Flag ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_status NOT IN ('dismissed', 'confirmed') THEN
        RAISE EXCEPTION 'Invalid status: Review status must be dismissed or confirmed.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_note) < 5 THEN
        RAISE EXCEPTION 'Review note required: A note of at least 5 characters is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, entity_type, entity_id, rule, status
    INTO v_flag
    FROM public.anomaly_flags
    WHERE id = p_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Flag not found: No anomaly flag exists with id %.', p_id
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.anomaly_flags
    SET status = v_clean_status,
        reviewed_by = v_admin_id,
        reviewed_at = now(),
        review_note = v_clean_note
    WHERE id = p_id;

    PERFORM public.log_admin_action(
        'anomaly_flag_' || v_clean_status,
        'anomaly_flag',
        p_id::text,
        jsonb_build_object(
            'entity_type', v_flag.entity_type,
            'entity_id', v_flag.entity_id,
            'rule', v_flag.rule,
            'previous_status', v_flag.status,
            'new_status', v_clean_status,
            'note', v_clean_note
        )
    );
END;
$$;

COMMENT ON FUNCTION public.admin_review_anomaly_flag(uuid, text, text) IS 'Admin RPC to dismiss or confirm an anomaly flag with a required review note and audit log.';

REVOKE EXECUTE ON FUNCTION public.admin_review_anomaly_flag(uuid, text, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_review_anomaly_flag(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_review_anomaly_flag(uuid, text, text) TO authenticated;

-- 3. Table: public.insight_snapshots (latest aggregate snapshots for admin UI)
CREATE TABLE IF NOT EXISTS public.insight_snapshots (
    kind text PRIMARY KEY,
    payload jsonb NOT NULL,
    provenance text NOT NULL DEFAULT 'live' CHECK (provenance IN ('live', 'synthetic', 'pilot', 'mixed')),
    computed_at timestamptz NOT NULL DEFAULT now(),
    computed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.insight_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS insight_snapshots_select_admin ON public.insight_snapshots;
CREATE POLICY insight_snapshots_select_admin
    ON public.insight_snapshots
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));
