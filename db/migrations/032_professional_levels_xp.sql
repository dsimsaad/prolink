-- ==============================================================================
-- Migration: 032_professional_levels_xp.sql
-- Purpose: Professional XP & Levels system.
--          - Adds xp and level columns to public.professional_profiles
--          - Protects xp and level from direct client edits
--          - Logs XP history in public.professional_xp_events (for animations & audit)
--          - Awards +50 XP on every completed job
--          - Awards +35 XP on 5-star review, +20 XP on 4-star review
--          - Deducts -15 XP on 2-star review, -25 XP on 1-star review (floor 0)
--          - Also creates a review_received notification on new reviews
--          - Backfills existing professionals from completed jobs and reviews
-- Run order: 32 (run after 031_favorite_professionals.sql).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Columns on professional_profiles
-- ------------------------------------------------------------------------------
ALTER TABLE public.professional_profiles
    ADD COLUMN IF NOT EXISTS xp integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS level integer NOT NULL DEFAULT 1;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_professional_profiles_xp_non_negative'
    ) THEN
        ALTER TABLE public.professional_profiles
            ADD CONSTRAINT chk_professional_profiles_xp_non_negative CHECK (xp >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_professional_profiles_level_min_one'
    ) THEN
        ALTER TABLE public.professional_profiles
            ADD CONSTRAINT chk_professional_profiles_level_min_one CHECK (level >= 1);
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Extend protect_sensitive_columns() to guard xp and level
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF CURRENT_USER IN ('authenticated', 'anon') THEN
        IF TG_TABLE_NAME = 'profiles' THEN
            IF NEW.role IS DISTINCT FROM OLD.role THEN
                RAISE EXCEPTION 'Unauthorized: Modifying role directly is restricted to administrators and system processes.'
                    USING ERRCODE = '42501';
            END IF;

            IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
               OR NEW.suspended_reason IS DISTINCT FROM OLD.suspended_reason
               OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at THEN
                RAISE EXCEPTION 'Unauthorized: Modifying account suspension columns directly is prohibited.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;

        IF TG_TABLE_NAME = 'professional_profiles' THEN
            IF NEW.status IS DISTINCT FROM OLD.status THEN
                RAISE EXCEPTION 'Unauthorized: Modifying application status directly is prohibited. Use apply_as_professional() or administrative review.'
                    USING ERRCODE = '42501';
            END IF;

            IF NEW.verified IS DISTINCT FROM OLD.verified THEN
                RAISE EXCEPTION 'Unauthorized: Modifying verification status directly is prohibited.'
                    USING ERRCODE = '42501';
            END IF;

            IF NEW.applied_at IS DISTINCT FROM OLD.applied_at
               OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
               OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
               OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
                RAISE EXCEPTION 'Unauthorized: Modifying application review metadata directly is prohibited.'
                    USING ERRCODE = '42501';
            END IF;

            IF NEW.response_rate IS DISTINCT FROM OLD.response_rate
               OR NEW.rating_count IS DISTINCT FROM OLD.rating_count
               OR NEW.rating_sum IS DISTINCT FROM OLD.rating_sum
               OR NEW.avg_rating_bayes IS DISTINCT FROM OLD.avg_rating_bayes THEN
                RAISE EXCEPTION 'Unauthorized: Modifying rating aggregations directly is prohibited.'
                    USING ERRCODE = '42501';
            END IF;

            IF NEW.xp IS DISTINCT FROM OLD.xp
               OR NEW.level IS DISTINCT FROM OLD.level THEN
                RAISE EXCEPTION 'Unauthorized: Modifying XP and level directly is prohibited.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. XP Event History Table (drives live & unseen center-screen star animations)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.professional_xp_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    professional_id uuid NOT NULL REFERENCES public.professional_profiles(profile_id) ON DELETE CASCADE,
    event_type text NOT NULL CHECK (event_type IN ('job_completed', 'review_good', 'review_bad', 'challenge_completed')),
    xp_delta integer NOT NULL,
    xp_after integer NOT NULL CHECK (xp_after >= 0),
    level_before integer NOT NULL CHECK (level_before >= 1),
    level_after integer NOT NULL CHECK (level_after >= 1),
    job_id uuid REFERENCES public.jobs(id) ON DELETE SET NULL,
    review_id uuid REFERENCES public.reviews(id) ON DELETE SET NULL,
    rating integer CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
    job_title text,
    challenge_key text,
    seen_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.professional_xp_events IS
    'Audit trail and realtime celebration feed of professional XP gains and deductions.';

CREATE INDEX IF NOT EXISTS idx_professional_xp_events_pro_created
    ON public.professional_xp_events (professional_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_professional_xp_events_pro_unseen
    ON public.professional_xp_events (professional_id, created_at ASC)
    WHERE seen_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_professional_xp_events_job_completed
    ON public.professional_xp_events (professional_id, job_id)
    WHERE event_type = 'job_completed' AND job_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_professional_xp_events_review
    ON public.professional_xp_events (review_id)
    WHERE review_id IS NOT NULL;

ALTER TABLE public.professional_xp_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "professional_xp_events_select_own" ON public.professional_xp_events;
CREATE POLICY "professional_xp_events_select_own"
    ON public.professional_xp_events
    FOR SELECT
    TO authenticated
    USING (professional_id = auth.uid());

DROP POLICY IF EXISTS "professional_xp_events_update_seen_own" ON public.professional_xp_events;
CREATE POLICY "professional_xp_events_update_seen_own"
    ON public.professional_xp_events
    FOR UPDATE
    TO authenticated
    USING (professional_id = auth.uid())
    WITH CHECK (professional_id = auth.uid());

-- Add to supabase_realtime publication if available
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
    ) AND NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'professional_xp_events'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.professional_xp_events;
    END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Level Calculation & Atomic XP Application Helpers
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_professional_level(p_xp integer)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_xp integer := GREATEST(0, COALESCE(p_xp, 0));
    v_level integer := 1;
    v_next_threshold integer;
BEGIN
    WHILE v_level < 99 LOOP
        v_next_threshold := 25 * v_level * (v_level + 3);
        EXIT WHEN v_xp < v_next_threshold;
        v_level := v_level + 1;
    END LOOP;
    RETURN v_level;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_professional_xp(
    p_professional_id uuid,
    p_event_type text,
    p_xp_delta integer,
    p_job_id uuid DEFAULT NULL,
    p_review_id uuid DEFAULT NULL,
    p_rating integer DEFAULT NULL,
    p_job_title text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_old_xp integer;
    v_old_level integer;
    v_new_xp integer;
    v_new_level integer;
BEGIN
    IF p_professional_id IS NULL OR p_xp_delta = 0 THEN
        RETURN;
    END IF;

    -- Prevent duplicate award for the same completed job
    IF p_event_type = 'job_completed' AND p_job_id IS NOT NULL THEN
        IF EXISTS (
            SELECT 1
            FROM public.professional_xp_events
            WHERE professional_id = p_professional_id
              AND job_id = p_job_id
              AND event_type = 'job_completed'
        ) THEN
            RETURN;
        END IF;
    END IF;

    -- Prevent duplicate award/deduction for the same review
    IF p_review_id IS NOT NULL THEN
        IF EXISTS (
            SELECT 1
            FROM public.professional_xp_events
            WHERE review_id = p_review_id
        ) THEN
            RETURN;
        END IF;
    END IF;

    SELECT xp, level
    INTO v_old_xp, v_old_level
    FROM public.professional_profiles
    WHERE profile_id = p_professional_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    v_old_xp := GREATEST(0, COALESCE(v_old_xp, 0));
    v_old_level := GREATEST(1, COALESCE(v_old_level, 1));
    v_new_xp := GREATEST(0, v_old_xp + p_xp_delta);
    v_new_level := public.calculate_professional_level(v_new_xp);

    UPDATE public.professional_profiles
    SET xp = v_new_xp,
        level = v_new_level
    WHERE profile_id = p_professional_id;

    INSERT INTO public.professional_xp_events (
        professional_id,
        event_type,
        xp_delta,
        xp_after,
        level_before,
        level_after,
        job_id,
        review_id,
        rating,
        job_title
    )
    VALUES (
        p_professional_id,
        p_event_type,
        p_xp_delta,
        v_new_xp,
        v_old_level,
        v_new_level,
        p_job_id,
        p_review_id,
        p_rating,
        p_job_title
    )
    ON CONFLICT DO NOTHING;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. Triggers for Job Completion & Reviews
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_job_completed_xp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.status = 'Completed'
       AND OLD.status IS DISTINCT FROM 'Completed'
       AND NEW.assigned_professional_id IS NOT NULL THEN
        PERFORM public.apply_professional_xp(
            NEW.assigned_professional_id,
            'job_completed',
            50,
            NEW.id,
            NULL,
            NULL,
            NEW.title
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_award_xp_on_job_completed ON public.jobs;
CREATE TRIGGER trg_award_xp_on_job_completed
    AFTER UPDATE OF status ON public.jobs
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_job_completed_xp();

CREATE OR REPLACE FUNCTION public.handle_review_xp_and_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_job_title text;
    v_delta integer := 0;
    v_event_type text;
BEGIN
    SELECT title INTO v_job_title
    FROM public.jobs
    WHERE id = NEW.job_id;

    IF NEW.rating >= 5 THEN
        v_delta := 35;
        v_event_type := 'review_good';
    ELSIF NEW.rating = 4 THEN
        v_delta := 20;
        v_event_type := 'review_good';
    ELSIF NEW.rating = 2 THEN
        v_delta := -15;
        v_event_type := 'review_bad';
    ELSIF NEW.rating <= 1 THEN
        v_delta := -25;
        v_event_type := 'review_bad';
    END IF;

    IF v_delta <> 0 AND v_event_type IS NOT NULL THEN
        PERFORM public.apply_professional_xp(
            NEW.professional_id,
            v_event_type,
            v_delta,
            NEW.job_id,
            NEW.id,
            NEW.rating,
            v_job_title
        );
    END IF;

    -- Notify the professional about the new review (includes XP delta metadata)
    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        NEW.professional_id,
        'review_received',
        jsonb_build_object(
            'job_id', NEW.job_id,
            'review_id', NEW.id,
            'title', COALESCE(v_job_title, 'Job'),
            'rating', NEW.rating,
            'xp_delta', v_delta
        ),
        now()
    );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_apply_xp_on_review ON public.reviews;
CREATE TRIGGER trg_apply_xp_on_review
    AFTER INSERT ON public.reviews
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_review_xp_and_notification();

-- ------------------------------------------------------------------------------
-- 6. Login Days & Challenge Claims (for /pro/level challenges)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.professional_login_days (
    professional_id uuid NOT NULL REFERENCES public.professional_profiles(profile_id) ON DELETE CASCADE,
    login_date date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (professional_id, login_date)
);

ALTER TABLE public.professional_login_days ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "professional_login_days_select_own" ON public.professional_login_days;
CREATE POLICY "professional_login_days_select_own"
    ON public.professional_login_days
    FOR SELECT
    TO authenticated
    USING (professional_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.professional_challenge_claims (
    professional_id uuid NOT NULL REFERENCES public.professional_profiles(profile_id) ON DELETE CASCADE,
    challenge_key text NOT NULL,
    xp_reward integer NOT NULL CHECK (xp_reward > 0),
    claimed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (professional_id, challenge_key)
);

ALTER TABLE public.professional_challenge_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "professional_challenge_claims_select_own" ON public.professional_challenge_claims;
CREATE POLICY "professional_challenge_claims_select_own"
    ON public.professional_challenge_claims
    FOR SELECT
    TO authenticated
    USING (professional_id = auth.uid());

CREATE OR REPLACE FUNCTION public.record_professional_login_day()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_today date := (now() AT TIME ZONE 'Asia/Karachi')::date;
    v_count integer := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN 0;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.professional_profiles WHERE profile_id = v_uid
    ) THEN
        RETURN 0;
    END IF;

    INSERT INTO public.professional_login_days (professional_id, login_date)
    VALUES (v_uid, v_today)
    ON CONFLICT DO NOTHING;

    SELECT COUNT(*)::integer INTO v_count
    FROM public.professional_login_days
    WHERE professional_id = v_uid;

    RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_professional_login_day() TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_professional_challenge(p_challenge_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_xp_reward integer;
    v_required integer;
    v_current integer := 0;
    v_title text;
    v_old_xp integer;
    v_old_level integer;
    v_new_xp integer;
    v_new_level integer;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.professional_challenge_claims
        WHERE professional_id = v_uid AND challenge_key = p_challenge_key
    ) THEN
        SELECT xp, level INTO v_old_xp, v_old_level
        FROM public.professional_profiles WHERE profile_id = v_uid;
        RETURN jsonb_build_object(
            'claimed', false,
            'xp_delta', 0,
            'xp_after', COALESCE(v_old_xp, 0),
            'level_before', COALESCE(v_old_level, 1),
            'level_after', COALESCE(v_old_level, 1)
        );
    END IF;

    CASE p_challenge_key
        WHEN 'login_3_days' THEN
            v_xp_reward := 25; v_required := 3; v_title := '3-Day Active Pro';
            SELECT COUNT(*)::integer INTO v_current FROM public.professional_login_days WHERE professional_id = v_uid;
        WHEN 'login_7_days' THEN
            v_xp_reward := 60; v_required := 7; v_title := '7-Day Consistent Pro';
            SELECT COUNT(*)::integer INTO v_current FROM public.professional_login_days WHERE professional_id = v_uid;
        WHEN 'login_14_days' THEN
            v_xp_reward := 120; v_required := 14; v_title := '14-Day Dedicated Pro';
            SELECT COUNT(*)::integer INTO v_current FROM public.professional_login_days WHERE professional_id = v_uid;
        WHEN 'jobs_1' THEN
            v_xp_reward := 30; v_required := 1; v_title := 'First Job Done';
            SELECT COUNT(*)::integer INTO v_current FROM public.jobs WHERE assigned_professional_id = v_uid AND status = 'Completed';
        WHEN 'jobs_5' THEN
            v_xp_reward := 75; v_required := 5; v_title := '5 Jobs Milestone';
            SELECT COUNT(*)::integer INTO v_current FROM public.jobs WHERE assigned_professional_id = v_uid AND status = 'Completed';
        WHEN 'jobs_15' THEN
            v_xp_reward := 150; v_required := 15; v_title := '15 Jobs Specialist';
            SELECT COUNT(*)::integer INTO v_current FROM public.jobs WHERE assigned_professional_id = v_uid AND status = 'Completed';
        WHEN 'jobs_30' THEN
            v_xp_reward := 300; v_required := 30; v_title := '30 Jobs Veteran';
            SELECT COUNT(*)::integer INTO v_current FROM public.jobs WHERE assigned_professional_id = v_uid AND status = 'Completed';
        WHEN 'review_five_star_1' THEN
            v_xp_reward := 40; v_required := 1; v_title := 'First 5-Star Review';
            SELECT COUNT(*)::integer INTO v_current FROM public.reviews WHERE professional_id = v_uid AND rating = 5;
        WHEN 'reviews_positive_5' THEN
            v_xp_reward := 100; v_required := 5; v_title := 'Customer Favourite';
            SELECT COUNT(*)::integer INTO v_current FROM public.reviews WHERE professional_id = v_uid AND rating >= 4;
        WHEN 'offers_10' THEN
            v_xp_reward := 35; v_required := 10; v_title := 'Active Quoter';
            SELECT COUNT(*)::integer INTO v_current FROM public.offers WHERE professional_id = v_uid;
        ELSE
            RAISE EXCEPTION 'Unknown challenge key: %', p_challenge_key USING ERRCODE = '22023';
    END CASE;

    IF v_current < v_required THEN
        RAISE EXCEPTION 'Challenge is not yet completed (% / %).', v_current, v_required USING ERRCODE = '22023';
    END IF;

    SELECT xp, level INTO v_old_xp, v_old_level
    FROM public.professional_profiles
    WHERE profile_id = v_uid
    FOR UPDATE;

    v_old_xp := GREATEST(0, COALESCE(v_old_xp, 0));
    v_old_level := GREATEST(1, COALESCE(v_old_level, 1));
    v_new_xp := v_old_xp + v_xp_reward;
    v_new_level := public.calculate_professional_level(v_new_xp);

    INSERT INTO public.professional_challenge_claims (professional_id, challenge_key, xp_reward)
    VALUES (v_uid, p_challenge_key, v_xp_reward);

    UPDATE public.professional_profiles
    SET xp = v_new_xp,
        level = v_new_level
    WHERE profile_id = v_uid;

    INSERT INTO public.professional_xp_events (
        professional_id,
        event_type,
        xp_delta,
        xp_after,
        level_before,
        level_after,
        job_title,
        challenge_key,
        seen_at
    )
    VALUES (
        v_uid,
        'challenge_completed',
        v_xp_reward,
        v_new_xp,
        v_old_level,
        v_new_level,
        v_title,
        p_challenge_key,
        now()
    );

    RETURN jsonb_build_object(
        'claimed', true,
        'xp_delta', v_xp_reward,
        'xp_after', v_new_xp,
        'level_before', v_old_level,
        'level_after', v_new_level
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_professional_challenge(text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 7. Backfill Existing Professionals' XP & Level from Completed Jobs & Reviews
-- ------------------------------------------------------------------------------
WITH job_xp AS (
    SELECT
        assigned_professional_id AS profile_id,
        COUNT(*)::integer * 50 AS earned_xp
    FROM public.jobs
    WHERE status = 'Completed'
      AND assigned_professional_id IS NOT NULL
    GROUP BY assigned_professional_id
),
review_xp AS (
    SELECT
        professional_id AS profile_id,
        SUM(
            CASE
                WHEN rating >= 5 THEN 35
                WHEN rating = 4 THEN 20
                WHEN rating = 2 THEN -15
                WHEN rating <= 1 THEN -25
                ELSE 0
            END
        )::integer AS delta_xp
    FROM public.reviews
    GROUP BY professional_id
),
totals AS (
    SELECT
        pp.profile_id,
        GREATEST(0, COALESCE(j.earned_xp, 0) + COALESCE(r.delta_xp, 0)) AS total_xp
    FROM public.professional_profiles pp
    LEFT JOIN job_xp j ON j.profile_id = pp.profile_id
    LEFT JOIN review_xp r ON r.profile_id = pp.profile_id
)
UPDATE public.professional_profiles pp
SET xp = t.total_xp,
    level = public.calculate_professional_level(t.total_xp)
FROM totals t
WHERE pp.profile_id = t.profile_id;
