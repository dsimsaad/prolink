-- ==============================================================================
-- Migration: 037_auto_award_challenges_xp.sql
-- Purpose: Automatically award XP and update professional_profiles.level as soon
--          as any challenge threshold is met (no manual claim required), keep
--          levels synced on login days / job completions / reviews / offers,
--          and backfill all completed challenges for existing professionals.
-- Run order: 37 (run after 032 through 036).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Ensure schema columns & constraints exist cleanly
-- ------------------------------------------------------------------------------
ALTER TABLE public.professional_profiles
    ADD COLUMN IF NOT EXISTS xp integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS level integer NOT NULL DEFAULT 1;

ALTER TABLE public.professional_xp_events
    ADD COLUMN IF NOT EXISTS challenge_key text;

DO $$
DECLARE
    v_conname text;
BEGIN
    SELECT con.conname INTO v_conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'professional_xp_events'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%event_type%'
    LIMIT 1;

    IF v_conname IS NOT NULL THEN
        EXECUTE format(
            'ALTER TABLE public.professional_xp_events DROP CONSTRAINT %I',
            v_conname
        );
    END IF;

    ALTER TABLE public.professional_xp_events
        ADD CONSTRAINT chk_professional_xp_events_event_type
        CHECK (event_type IN ('job_completed', 'review_good', 'review_bad', 'challenge_completed'));
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Sync & auto-award all completed challenges for a professional
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_professional_challenges(
    p_professional_id uuid,
    p_mark_seen boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_xp integer;
    v_level integer;
    v_level_before integer;
    v_level_after integer;
    v_login_days integer := 0;
    v_completed_jobs integer := 0;
    v_five_star integer := 0;
    v_positive_reviews integer := 0;
    v_offers_sent integer := 0;
    v_awarded jsonb := '[]'::jsonb;
    v_rec record;
    v_inserted_key text;
BEGIN
    IF p_professional_id IS NULL THEN
        RETURN jsonb_build_object('xp', 0, 'level', 1, 'awarded', '[]'::jsonb);
    END IF;

    SELECT xp, level
    INTO v_xp, v_level
    FROM public.professional_profiles
    WHERE profile_id = p_professional_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('xp', 0, 'level', 1, 'awarded', '[]'::jsonb);
    END IF;

    v_xp := GREATEST(0, COALESCE(v_xp, 0));

    SELECT GREATEST(1, COUNT(*)::integer) INTO v_login_days
    FROM public.professional_login_days
    WHERE professional_id = p_professional_id;

    SELECT COUNT(*)::integer INTO v_completed_jobs
    FROM public.jobs
    WHERE assigned_professional_id = p_professional_id
      AND status = 'Completed';

    SELECT
        COUNT(*) FILTER (WHERE rating = 5)::integer,
        COUNT(*) FILTER (WHERE rating >= 4)::integer
    INTO v_five_star, v_positive_reviews
    FROM public.reviews
    WHERE professional_id = p_professional_id;

    SELECT COUNT(*)::integer INTO v_offers_sent
    FROM public.offers
    WHERE professional_id = p_professional_id;

    FOR v_rec IN
        SELECT * FROM (
            VALUES
                ('login_3_days',      3,  25,  '3-Day Active Pro',       v_login_days),
                ('login_7_days',      7,  60,  '7-Day Consistent Pro',   v_login_days),
                ('login_14_days',     14, 120, '14-Day Dedicated Pro',   v_login_days),
                ('jobs_1',            1,  30,  'First Job Done',         v_completed_jobs),
                ('jobs_5',            5,  75,  '5 Jobs Milestone',       v_completed_jobs),
                ('jobs_15',           15, 150, '15 Jobs Specialist',     v_completed_jobs),
                ('jobs_30',           30, 300, '30 Jobs Veteran',        v_completed_jobs),
                ('review_five_star_1',1,  40,  'First 5-Star Review',    v_five_star),
                ('reviews_positive_5',5,  100, 'Customer Favourite',     v_positive_reviews),
                ('offers_10',         10, 35,  'Active Quoter',          v_offers_sent)
        ) AS defs(challenge_key, target_val, xp_reward, title, current_val)
    LOOP
        IF v_rec.current_val >= v_rec.target_val THEN
            INSERT INTO public.professional_challenge_claims (
                professional_id,
                challenge_key,
                xp_reward
            )
            VALUES (p_professional_id, v_rec.challenge_key, v_rec.xp_reward)
            ON CONFLICT (professional_id, challenge_key) DO NOTHING
            RETURNING challenge_key INTO v_inserted_key;

            IF v_inserted_key IS NOT NULL THEN
                v_level_before := public.calculate_professional_level(v_xp);
                v_xp := v_xp + v_rec.xp_reward;
                v_level_after := public.calculate_professional_level(v_xp);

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
                    p_professional_id,
                    'challenge_completed',
                    v_rec.xp_reward,
                    v_xp,
                    v_level_before,
                    v_level_after,
                    v_rec.title,
                    v_rec.challenge_key,
                    CASE WHEN p_mark_seen THEN now() ELSE NULL END
                );

                v_awarded := v_awarded || jsonb_build_array(
                    jsonb_build_object(
                        'challenge_key', v_rec.challenge_key,
                        'title', v_rec.title,
                        'xp_delta', v_rec.xp_reward,
                        'xp_after', v_xp,
                        'level_before', v_level_before,
                        'level_after', v_level_after
                    )
                );
            END IF;
        END IF;
    END LOOP;

    v_level := public.calculate_professional_level(v_xp);

    UPDATE public.professional_profiles
    SET xp = v_xp,
        level = v_level
    WHERE profile_id = p_professional_id
      AND (xp IS DISTINCT FROM v_xp OR level IS DISTINCT FROM v_level);

    RETURN jsonb_build_object(
        'xp', v_xp,
        'level', v_level,
        'awarded', v_awarded
    );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_professional_challenges(uuid, boolean) FROM public;
REVOKE ALL ON FUNCTION public.sync_professional_challenges(uuid, boolean) FROM anon;

CREATE OR REPLACE FUNCTION public.sync_my_professional_challenges()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    RETURN public.sync_professional_challenges(v_uid, false);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.sync_my_professional_challenges() FROM public;
REVOKE EXECUTE ON FUNCTION public.sync_my_professional_challenges() FROM anon;
GRANT EXECUTE ON FUNCTION public.sync_my_professional_challenges() TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Trigger updates so challenges auto-award immediately upon completion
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
        PERFORM public.sync_professional_challenges(NEW.assigned_professional_id, false);
    END IF;
    RETURN NEW;
END;
$$;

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

    PERFORM public.sync_professional_challenges(NEW.professional_id, false);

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

    PERFORM public.sync_professional_challenges(v_uid, false);

    RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_professional_login_day() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_offer_challenge_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.professional_id IS NOT NULL THEN
        PERFORM public.sync_professional_challenges(NEW.professional_id, false);
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_challenges_on_offer ON public.offers;
CREATE TRIGGER trg_sync_challenges_on_offer
    AFTER INSERT ON public.offers
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_offer_challenge_sync();

-- ------------------------------------------------------------------------------
-- 4. Backfill all completed challenges & recalculate levels for existing pros
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_rec record;
BEGIN
    FOR v_rec IN SELECT profile_id FROM public.professional_profiles LOOP
        PERFORM public.sync_professional_challenges(v_rec.profile_id, true);
    END LOOP;
END;
$$;
