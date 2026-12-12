-- ==============================================================================
-- Migration: 039_disable_review_received_notifications.sql
-- Purpose: Stop creating review_received notifications when customers submit
--          reviews (preserving professional XP & challenge syncing) so
--          professionals cannot trace anonymous reviews back to a specific job
--          or customer via real-time/in-app alerts. Also cleans up any existing
--          review_received notifications.
-- Run order: 39 (run after 038_performance_indexes_rls_and_overviews.sql)
-- ==============================================================================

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

    -- Review notifications are intentionally disabled to protect reviewer anonymity.
    RETURN NEW;
END;
$$;

DELETE FROM public.notifications
WHERE type IN ('review_received', 'review');
