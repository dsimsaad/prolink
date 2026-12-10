-- ==============================================================================
-- Migration: 038_performance_indexes_rls_and_overviews.sql
-- Status: DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR
-- Purpose:
--   1. Add missing composite, partial, and participant indexes for hot list,
--      feed, chat, notification, contact-lookup, and admin queries.
--   2. Rewrite RLS policies so auth.uid(), is_admin(), and zero/constant-arg
--      helper calls are wrapped as scalar InitPlans ((SELECT ...)) evaluated
--      once per statement without changing any access rules.
--   3. Optimize my_conversations(), unread_message_count(), admin_overview(),
--      get_public_landing_professionals(), and can_see_job_image().
--   4. Add SECURITY INVOKER overview RPCs customer_overview() and
--      professional_overview() to collapse dashboard SSR waterfalls into 1 RTT.
-- Run order: 38 (run after 037_auto_award_challenges_xp.sql).
-- ==============================================================================

-- ==============================================================================
-- SECTION A: MISSING COMPOSITE & PARTIAL INDEXES
-- Note: Every index below was checked against existing indexes in 001..037.
-- Redundant single-column indexes (e.g. idx_jobs_customer_id superseded by
-- idx_jobs_customer_created_at_desc, idx_offers_job_id superseded by
-- idx_offers_job_created_asc, idx_offers_professional_id superseded by
-- idx_offers_pro_created_desc) are left untouched here for zero write-risk and
-- can be pruned later in a dedicated cleanup migration after confirming plans.
-- ==============================================================================

-- A1. Chat conversations: serves my_conversations(), unread_message_count(),
--     and participant RLS lookups (zero participant indexes existed previously).
CREATE INDEX IF NOT EXISTS idx_conversations_customer_last_seq
    ON public.conversations (customer_id, last_message_seq DESC NULLS LAST, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conversations_pro_last_seq
    ON public.conversations (professional_id, last_message_seq DESC NULLS LAST, created_at DESC);

-- A2. Chat messages: covering partial index for unread counting and latest active message lookups.
CREATE INDEX IF NOT EXISTS idx_messages_conv_seq_active
    ON public.messages (conversation_id, seq DESC)
    INCLUDE (sender_id)
    WHERE deleted_at IS NULL;

-- A3. Notifications: partial index for O(unread) badge counts + composite sort for inbox bell/lists.
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON public.notifications (user_id)
    WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_notifications_user_created_desc
    ON public.notifications (user_id, created_at DESC);

-- A4. Jobs: partial/composite indexes for open opportunity feed, assigned pro list,
--     admin sorting/filtering, disputed review queue, and can_see_contact() lookups.
CREATE INDEX IF NOT EXISTS idx_jobs_open_feed
    ON public.jobs (created_at DESC, category_id, area_id)
    WHERE status IN ('Open', 'Offers received');

CREATE INDEX IF NOT EXISTS idx_jobs_assigned_pro_updated_desc
    ON public.jobs (assigned_professional_id, updated_at DESC)
    WHERE assigned_professional_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_created_at_desc
    ON public.jobs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_jobs_category_created_desc
    ON public.jobs (category_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_jobs_area_created_desc
    ON public.jobs (area_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_jobs_disputed_updated_asc
    ON public.jobs (updated_at ASC)
    WHERE status = 'Disputed';

CREATE INDEX IF NOT EXISTS idx_jobs_contact_lookup
    ON public.jobs (customer_id, assigned_professional_id)
    WHERE status IN ('Assigned', 'In progress', 'Completed', 'Disputed');

-- A5. Offers: pro offers list, job detail offer timeline, and accepted offer lookups.
CREATE INDEX IF NOT EXISTS idx_offers_pro_created_desc
    ON public.offers (professional_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_offers_job_created_asc
    ON public.offers (job_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_offers_job_accepted
    ON public.offers (job_id)
    WHERE status = 'accepted';

-- A6. Professional profiles: pending application queue sorted by applied_at.
CREATE INDEX IF NOT EXISTS idx_professional_profiles_status_applied_desc
    ON public.professional_profiles (status, applied_at DESC);

-- A7. Reviews: professional reviews list sorted newest-first.
CREATE INDEX IF NOT EXISTS idx_reviews_pro_created_desc
    ON public.reviews (professional_id, created_at DESC);

-- A8. Moderation reports: open report queue and reporter history.
CREATE INDEX IF NOT EXISTS idx_reports_open_created_asc
    ON public.reports (created_at ASC)
    WHERE status = 'open';

CREATE INDEX IF NOT EXISTS idx_reports_reporter_created_desc
    ON public.reports (reporter_id, created_at DESC);

-- ==============================================================================
-- SECTION B: RLS INITPLAN PERFORMANCE REWRITES (ZERO ACCESS RULE CHANGES)
-- Wraps bare auth.uid(), public.is_admin(), and public.is_approved_professional((SELECT auth.uid()))
-- inside scalar (SELECT ...) subqueries so Postgres evaluates them once per
-- statement instead of per scanned row.
-- ==============================================================================

-- B1. Favorites (from 031: replace bare auth.uid() with (SELECT auth.uid()))
DROP POLICY IF EXISTS "favorite_professionals_select_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_select_own"
    ON public.favorite_professionals
    FOR SELECT
    TO authenticated
    USING (customer_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "favorite_professionals_insert_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_insert_own"
    ON public.favorite_professionals
    FOR INSERT
    TO authenticated
    WITH CHECK (
        customer_id = (SELECT auth.uid())
        AND customer_id <> professional_id
    );

DROP POLICY IF EXISTS "favorite_professionals_delete_own" ON public.favorite_professionals;
CREATE POLICY "favorite_professionals_delete_own"
    ON public.favorite_professionals
    FOR DELETE
    TO authenticated
    USING (customer_id = (SELECT auth.uid()));

-- B2. Professional XP & Challenge tables (from 032: replace bare auth.uid())
DROP POLICY IF EXISTS "professional_xp_events_select_own" ON public.professional_xp_events;
CREATE POLICY "professional_xp_events_select_own"
    ON public.professional_xp_events
    FOR SELECT
    TO authenticated
    USING (professional_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "professional_xp_events_update_seen_own" ON public.professional_xp_events;
CREATE POLICY "professional_xp_events_update_seen_own"
    ON public.professional_xp_events
    FOR UPDATE
    TO authenticated
    USING (professional_id = (SELECT auth.uid()))
    WITH CHECK (professional_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "professional_login_days_select_own" ON public.professional_login_days;
CREATE POLICY "professional_login_days_select_own"
    ON public.professional_login_days
    FOR SELECT
    TO authenticated
    USING (professional_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "professional_challenge_claims_select_own" ON public.professional_challenge_claims;
CREATE POLICY "professional_challenge_claims_select_own"
    ON public.professional_challenge_claims
    FOR SELECT
    TO authenticated
    USING (professional_id = (SELECT auth.uid()));

-- B3. Core lookup admin policies
DROP POLICY IF EXISTS "categories_admin_all" ON public.categories;
CREATE POLICY "categories_admin_all"
    ON public.categories
    FOR ALL
    TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "areas_admin_all" ON public.areas;
CREATE POLICY "areas_admin_all"
    ON public.areas
    FOR ALL
    TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "area_edges_admin_all" ON public.area_edges;
CREATE POLICY "area_edges_admin_all"
    ON public.area_edges
    FOR ALL
    TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

-- B4. Profiles & professional profiles/skills/areas
DROP POLICY IF EXISTS "profiles_admin_update" ON public.profiles;
CREATE POLICY "profiles_admin_update"
    ON public.profiles
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "professional_profiles_read_authenticated" ON public.professional_profiles;
CREATE POLICY "professional_profiles_read_authenticated"
    ON public.professional_profiles
    FOR SELECT
    TO authenticated
    USING (
        status = 'approved'
        OR profile_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "professional_profiles_admin_update" ON public.professional_profiles;
CREATE POLICY "professional_profiles_admin_update"
    ON public.professional_profiles
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "professional_skills_read" ON public.professional_skills;
CREATE POLICY "professional_skills_read"
    ON public.professional_skills
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.professional_profiles pp
            WHERE pp.profile_id = professional_skills.professional_id
              AND (
                  pp.status = 'approved'
                  OR pp.profile_id = (SELECT auth.uid())
                  OR (SELECT public.is_admin())
              )
        )
    );

DROP POLICY IF EXISTS "professional_areas_read" ON public.professional_areas;
CREATE POLICY "professional_areas_read"
    ON public.professional_areas
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.professional_profiles pp
            WHERE pp.profile_id = professional_areas.professional_id
              AND (
                  pp.status = 'approved'
                  OR pp.profile_id = (SELECT auth.uid())
                  OR (SELECT public.is_admin())
              )
        )
    );

-- B5. Jobs & Offers
DROP POLICY IF EXISTS "jobs_select_authorized" ON public.jobs;
CREATE POLICY "jobs_select_authorized"
    ON public.jobs
    FOR SELECT
    TO authenticated
    USING (
        customer_id = (SELECT auth.uid())
        OR (
            status IN ('Open', 'Offers received')
            AND customer_id <> (SELECT auth.uid())
            AND (SELECT public.is_approved_professional((SELECT auth.uid())))
            AND (
                target_professional_id IS NULL
                OR target_professional_id = (SELECT auth.uid())
            )
        )
        OR (
            assigned_professional_id = (SELECT auth.uid())
            AND (SELECT public.is_approved_professional((SELECT auth.uid())))
        )
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "jobs_update_customer" ON public.jobs;
CREATE POLICY "jobs_update_customer"
    ON public.jobs
    FOR UPDATE
    TO authenticated
    USING (
        customer_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    )
    WITH CHECK (
        customer_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "jobs_delete_customer" ON public.jobs;
CREATE POLICY "jobs_delete_customer"
    ON public.jobs
    FOR DELETE
    TO authenticated
    USING (
        (
            customer_id = (SELECT auth.uid())
            AND status IN ('Draft', 'Open', 'Offers received', 'Cancelled', 'Expired')
        )
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "offers_select_authorized" ON public.offers;
CREATE POLICY "offers_select_authorized"
    ON public.offers
    FOR SELECT
    TO authenticated
    USING (
        professional_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = offers.job_id
              AND j.customer_id = (SELECT auth.uid())
        )
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "offers_update_customer" ON public.offers;
CREATE POLICY "offers_update_customer"
    ON public.offers
    FOR UPDATE
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = offers.job_id
              AND j.customer_id = (SELECT auth.uid())
        )
        OR professional_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    )
    WITH CHECK (
        EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = offers.job_id
              AND j.customer_id = (SELECT auth.uid())
        )
        OR professional_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

-- B6. Messaging, Job Events, Reports, Admin tables & Locations
DROP POLICY IF EXISTS "conversations_select_participants" ON public.conversations;
CREATE POLICY "conversations_select_participants"
    ON public.conversations
    FOR SELECT
    TO authenticated
    USING (
        customer_id = (SELECT auth.uid())
        OR professional_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "messages_select_participants" ON public.messages;
CREATE POLICY "messages_select_participants"
    ON public.messages
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.conversations c
            LEFT JOIN public.jobs j ON j.id = c.job_id
            WHERE c.id = messages.conversation_id
              AND (
                  c.customer_id = (SELECT auth.uid())
                  OR c.professional_id = (SELECT auth.uid())
                  OR (
                      (SELECT public.is_admin())
                      AND j.status = 'Disputed'
                  )
              )
        )
    );

DROP POLICY IF EXISTS "message_reactions_select_participants" ON public.message_reactions;
CREATE POLICY "message_reactions_select_participants"
    ON public.message_reactions
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.messages m
            JOIN public.conversations c ON c.id = m.conversation_id
            LEFT JOIN public.jobs j ON j.id = c.job_id
            WHERE m.id = message_reactions.message_id
              AND (
                  c.customer_id = (SELECT auth.uid())
                  OR c.professional_id = (SELECT auth.uid())
                  OR (
                      (SELECT public.is_admin())
                      AND j.status = 'Disputed'
                  )
              )
        )
    );

DROP POLICY IF EXISTS "job_events_select_admin" ON public.job_events;
CREATE POLICY "job_events_select_admin"
    ON public.job_events
    FOR SELECT
    TO authenticated
    USING (
        (SELECT public.is_admin())
        OR EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = job_events.job_id
              AND (
                  j.customer_id = (SELECT auth.uid())
                  OR j.assigned_professional_id = (SELECT auth.uid())
              )
        )
    );

DROP POLICY IF EXISTS "job_events_insert_customer" ON public.job_events;
CREATE POLICY "job_events_insert_customer"
    ON public.job_events
    FOR INSERT
    TO authenticated
    WITH CHECK (
        actor_id = (SELECT auth.uid())
        OR EXISTS (
            SELECT 1
            FROM public.jobs j
            WHERE j.id = job_events.job_id
              AND (
                  j.customer_id = (SELECT auth.uid())
                  OR j.assigned_professional_id = (SELECT auth.uid())
              )
        )
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "reports_select_own_or_admin" ON public.reports;
CREATE POLICY "reports_select_own_or_admin"
    ON public.reports
    FOR SELECT
    TO authenticated
    USING (
        reporter_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

DROP POLICY IF EXISTS "admin_actions_select_admin" ON public.admin_actions;
CREATE POLICY "admin_actions_select_admin"
    ON public.admin_actions
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "admin_announcements_select_admin" ON public.admin_announcements;
CREATE POLICY "admin_announcements_select_admin"
    ON public.admin_announcements
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "professional_locations_select_owner_or_admin" ON public.professional_locations;
CREATE POLICY "professional_locations_select_owner_or_admin"
    ON public.professional_locations
    FOR SELECT
    TO authenticated
    USING (
        profile_id = (SELECT auth.uid())
        OR (SELECT public.is_admin())
    );

-- ==============================================================================
-- SECTION C: OPTIMIZE EXISTING FUNCTIONS (IDENTICAL RESULTS, FEWER SCANS)
-- ==============================================================================

-- C1. can_see_contact: wrap internal is_admin() with (SELECT public.is_admin())
CREATE OR REPLACE FUNCTION public.can_see_contact(target uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_viewer_id uuid;
BEGIN
    v_viewer_id := (SELECT auth.uid());

    IF v_viewer_id IS NULL THEN
        RETURN false;
    END IF;

    IF v_viewer_id = target THEN
        RETURN true;
    END IF;

    IF (SELECT public.is_admin()) THEN
        RETURN true;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.jobs j
        WHERE (
            (j.customer_id = v_viewer_id AND j.assigned_professional_id = target)
            OR
            (j.customer_id = target AND j.assigned_professional_id = v_viewer_id)
        )
        AND j.status IN ('Assigned', 'In progress', 'Completed', 'Disputed')
    );
END;
$$;

-- C2. can_see_job_location: wrap internal is_admin()
CREATE OR REPLACE FUNCTION public.can_see_job_location(p_job_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_viewer_id uuid;
BEGIN
    v_viewer_id := (SELECT auth.uid());
    IF v_viewer_id IS NULL OR p_job_id IS NULL THEN
        RETURN false;
    END IF;

    IF (SELECT public.is_admin()) THEN
        RETURN true;
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.jobs j
        WHERE j.id = p_job_id
          AND (
              j.customer_id = v_viewer_id
              OR (
                  j.assigned_professional_id = v_viewer_id
                  AND j.status IN ('Assigned', 'In progress', 'Completed', 'Disputed')
              )
          )
    );
END;
$$;

-- C3. can_see_job_image: parse UUID prefix once instead of j.customer_id::text = ...
CREATE OR REPLACE FUNCTION public.can_see_job_image(
    p_object_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    WITH parsed AS (
        SELECT
            (SELECT auth.uid()) AS uid,
            split_part(COALESCE(p_object_name, ''), '/', 1) AS prefix
    )
    SELECT CASE
        WHEN parsed.uid IS NULL
             OR p_object_name IS NULL
             OR position('..' IN p_object_name) > 0 THEN false
        WHEN parsed.prefix = parsed.uid::text THEN true
        WHEN (SELECT public.is_admin()) THEN true
        WHEN (SELECT public.is_approved_professional(parsed.uid))
             AND parsed.prefix ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
             THEN EXISTS (
                 SELECT 1
                 FROM public.jobs j
                 WHERE j.customer_id = parsed.prefix::uuid
                   AND EXISTS (
                       SELECT 1
                       FROM jsonb_array_elements(j.images) elem
                       WHERE elem->>'path' = p_object_name
                   )
                   AND (
                       (
                           j.status IN ('Open', 'Offers received')
                           AND j.customer_id <> parsed.uid
                           AND (
                               j.target_professional_id IS NULL
                               OR j.target_professional_id = parsed.uid
                           )
                       )
                       OR j.assigned_professional_id = parsed.uid
                   )
             )
        ELSE false
    END
    FROM parsed;
$$;

-- C4. my_conversations: single auth.uid() CTE + short-circuit read threads without scanning messages
CREATE OR REPLACE FUNCTION public.my_conversations(
    p_limit int DEFAULT 30,
    p_before_seq bigint DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    job_id uuid,
    job_title text,
    job_status text,
    other_user_id uuid,
    other_user_name text,
    last_message_seq bigint,
    last_message_preview text,
    last_message_at timestamptz,
    last_message_sender_id uuid,
    my_last_read_seq bigint,
    other_last_read_seq bigint,
    unread_count bigint,
    created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    WITH me AS (
        SELECT (SELECT auth.uid()) AS uid
    ),
    base AS (
        SELECT
            c.id,
            c.job_id,
            j.title AS job_title,
            j.status AS job_status,
            CASE WHEN c.customer_id = me.uid THEN c.professional_id ELSE c.customer_id END AS other_user_id,
            c.last_message_seq,
            c.last_message_preview,
            c.last_message_at,
            c.last_message_sender_id,
            CASE WHEN c.customer_id = me.uid THEN c.customer_last_read_seq ELSE c.professional_last_read_seq END AS my_last_read_seq,
            CASE WHEN c.customer_id = me.uid THEN c.professional_last_read_seq ELSE c.customer_last_read_seq END AS other_last_read_seq,
            c.created_at,
            me.uid AS me_uid
        FROM me
        JOIN public.conversations c
          ON (c.customer_id = me.uid OR c.professional_id = me.uid)
        JOIN public.jobs j ON j.id = c.job_id
        WHERE p_before_seq IS NULL
           OR COALESCE(c.last_message_seq, 0) < p_before_seq
        ORDER BY c.last_message_seq DESC NULLS LAST, c.created_at DESC
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100)
    )
    SELECT
        b.id,
        b.job_id,
        b.job_title,
        b.job_status,
        b.other_user_id,
        COALESCE(NULLIF(btrim(op.full_name), ''), 'User') AS other_user_name,
        b.last_message_seq,
        b.last_message_preview,
        b.last_message_at,
        b.last_message_sender_id,
        b.my_last_read_seq,
        b.other_last_read_seq,
        CASE
            WHEN COALESCE(b.last_message_seq, 0) <= COALESCE(b.my_last_read_seq, 0) THEN 0::bigint
            ELSE COALESCE(u.cnt, 0::bigint)
        END AS unread_count,
        b.created_at
    FROM base b
    LEFT JOIN public.profiles op ON op.id = b.other_user_id
    LEFT JOIN LATERAL (
        SELECT count(*)::bigint AS cnt
        FROM public.messages m
        WHERE b.last_message_seq > b.my_last_read_seq
          AND m.conversation_id = b.id
          AND m.seq > b.my_last_read_seq
          AND m.sender_id <> b.me_uid
          AND m.deleted_at IS NULL
    ) u ON true;
$$;

-- C5. unread_message_count: short-circuit read conversations + single auth.uid() CTE
CREATE OR REPLACE FUNCTION public.unread_message_count()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    WITH me AS (
        SELECT (SELECT auth.uid()) AS uid
    ),
    candidate AS (
        SELECT
            c.id,
            me.uid AS me_uid,
            CASE WHEN c.customer_id = me.uid THEN c.customer_last_read_seq ELSE c.professional_last_read_seq END AS my_last_read_seq
        FROM me
        JOIN public.conversations c
          ON (c.customer_id = me.uid OR c.professional_id = me.uid)
        WHERE COALESCE(c.last_message_seq, 0) > CASE
            WHEN c.customer_id = me.uid THEN COALESCE(c.customer_last_read_seq, 0)
            ELSE COALESCE(c.professional_last_read_seq, 0)
        END
    )
    SELECT COALESCE(sum(u.cnt), 0)::bigint
    FROM candidate cand
    CROSS JOIN LATERAL (
        SELECT count(*)::bigint AS cnt
        FROM public.messages m
        WHERE m.conversation_id = cand.id
          AND m.seq > cand.my_last_read_seq
          AND m.sender_id <> cand.me_uid
          AND m.deleted_at IS NULL
    ) u;
$$;

-- C6. get_public_landing_professionals: direct indexed column predicates + single skills scan
CREATE OR REPLACE FUNCTION public.get_public_landing_professionals()
RETURNS TABLE (
    profile_id uuid,
    full_name text,
    bio text,
    avatar_url text,
    years_experience integer,
    availability text,
    verified boolean,
    rating_count integer,
    avg_rating numeric(4,2),
    level integer,
    category_names text[],
    skill_tags text[],
    area_names text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        pp.profile_id,
        COALESCE(NULLIF(TRIM(p.full_name), ''), 'Professional')::text AS full_name,
        pp.bio,
        NULLIF(TRIM(COALESCE(pp.avatar_url, '')), '')::text AS avatar_url,
        COALESCE(pp.years_experience, 0)::integer AS years_experience,
        COALESCE(pp.availability, 'available')::text AS availability,
        COALESCE(pp.verified, false) AS verified,
        COALESCE(pp.rating_count, 0)::integer AS rating_count,
        CASE
            WHEN COALESCE(pp.rating_count, 0) > 0 AND pp.rating_sum IS NOT NULL
                THEN ROUND(LEAST(5.0, GREATEST(1.0, pp.rating_sum::numeric / pp.rating_count)), 2)
            ELSE pp.avg_rating_bayes::numeric(4,2)
        END AS avg_rating,
        GREATEST(1, COALESCE(pp.level, 1))::integer AS level,
        COALESCE(skill_agg.category_names, ARRAY[]::text[]) AS category_names,
        COALESCE(skill_agg.skill_tags, ARRAY[]::text[]) AS skill_tags,
        COALESCE(area_agg.area_names, ARRAY[]::text[]) AS area_names
    FROM public.professional_profiles pp
    JOIN public.profiles p ON p.id = pp.profile_id
    LEFT JOIN LATERAL (
        SELECT
            array_agg(DISTINCT c.name ORDER BY c.name) FILTER (WHERE c.is_active = true) AS category_names,
            array_agg(DISTINCT TRIM(tag_val) ORDER BY TRIM(tag_val)) FILTER (WHERE NULLIF(TRIM(tag_val), '') IS NOT NULL) AS skill_tags
        FROM public.professional_skills ps
        LEFT JOIN public.categories c ON c.id = ps.category_id
        LEFT JOIN LATERAL unnest(COALESCE(ps.skill_tags, ARRAY[]::text[])) AS tag_val ON true
        WHERE ps.professional_id = pp.profile_id
    ) skill_agg ON true
    LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT a.name ORDER BY a.name) AS area_names
        FROM public.professional_areas pa
        JOIN public.areas a ON a.id = pa.area_id
        WHERE pa.professional_id = pp.profile_id
    ) area_agg ON true
    WHERE pp.status = 'approved'
      AND COALESCE(p.is_suspended, false) = false;
$$;

-- C7. admin_overview: allow partial index idx_reports_open_created_asc on reports
CREATE OR REPLACE FUNCTION public.admin_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_total_users bigint;
    v_new_users_7d bigint;
    v_pros_by_status jsonb;
    v_jobs_by_status jsonb;
    v_jobs_7d bigint;
    v_open_reports bigint;
    v_disputed_jobs bigint;
    v_pending_apps bigint;
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can view overview metrics.'
            USING ERRCODE = '42501';
    END IF;

    SELECT count(*),
           count(*) FILTER (WHERE created_at >= now() - interval '7 days')
    INTO v_total_users, v_new_users_7d
    FROM public.profiles;

    SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE status = 'pending'),
        'approved', count(*) FILTER (WHERE status = 'approved'),
        'rejected', count(*) FILTER (WHERE status = 'rejected'),
        'suspended', count(*) FILTER (WHERE status = 'suspended')
    ),
    count(*) FILTER (WHERE status = 'pending')
    INTO v_pros_by_status, v_pending_apps
    FROM public.professional_profiles;

    SELECT jsonb_build_object(
        'Draft', count(*) FILTER (WHERE status = 'Draft'),
        'Open', count(*) FILTER (WHERE status = 'Open'),
        'Offers received', count(*) FILTER (WHERE status = 'Offers received'),
        'Assigned', count(*) FILTER (WHERE status = 'Assigned'),
        'In progress', count(*) FILTER (WHERE status = 'In progress'),
        'Completed', count(*) FILTER (WHERE status = 'Completed'),
        'Cancelled', count(*) FILTER (WHERE status = 'Cancelled'),
        'Expired', count(*) FILTER (WHERE status = 'Expired'),
        'Disputed', count(*) FILTER (WHERE status = 'Disputed')
    ),
    count(*) FILTER (WHERE created_at >= now() - interval '7 days'),
    count(*) FILTER (WHERE status = 'Disputed')
    INTO v_jobs_by_status, v_jobs_7d, v_disputed_jobs
    FROM public.jobs;

    SELECT count(*)
    INTO v_open_reports
    FROM public.reports
    WHERE status = 'open';

    RETURN jsonb_build_object(
        'total_users', COALESCE(v_total_users, 0),
        'new_users_last_7_days', COALESCE(v_new_users_7d, 0),
        'professionals_by_status', COALESCE(v_pros_by_status, '{}'::jsonb),
        'jobs_by_status', COALESCE(v_jobs_by_status, '{}'::jsonb),
        'jobs_last_7_days', COALESCE(v_jobs_7d, 0),
        'open_reports', COALESCE(v_open_reports, 0),
        'disputed_jobs', COALESCE(v_disputed_jobs, 0),
        'pending_applications', COALESCE(v_pending_apps, 0)
    );
END;
$$;

-- ==============================================================================
-- SECTION D: SINGLE-ROUND-TRIP OVERVIEW AGGREGATE RPCS (SECURITY INVOKER)
-- Replaces 9-to-20 separate overview queries with 1 SQL round trip while strictly
-- honoring RLS via SECURITY INVOKER.
-- ==============================================================================

-- D1. customer_overview(): matches fetchCustomerOverviewData() in web/src/lib/customer/queries.ts
CREATE OR REPLACE FUNCTION public.customer_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    WITH me AS (
        SELECT (SELECT auth.uid()) AS uid
    ),
    my_jobs AS (
        SELECT
            j.id,
            j.customer_id,
            j.title,
            j.description,
            j.category_id,
            j.area_id,
            j.budget_min,
            j.budget_max,
            CASE WHEN j.urgency = 'urgent' THEN 'urgent' ELSE 'normal' END AS urgency,
            j.status,
            j.assigned_professional_id,
            j.target_professional_id,
            j.preferred_date,
            j.expires_at,
            j.work_started_at,
            j.professional_marked_done_at,
            j.created_at,
            j.updated_at
        FROM me
        JOIN public.jobs j ON j.customer_id = me.uid
        ORDER BY j.created_at DESC
        LIMIT 100
    ),
    job_rows AS (
        SELECT
            mj.*,
            COALESCE(c.name, 'General') AS category_name,
            COALESCE(a.name, 'Lahore') AS area_name,
            CASE
                WHEN mj.target_professional_id IS NOT NULL
                    THEN COALESCE(NULLIF(tp.full_name, ''), 'Professional')
                ELSE NULL
            END AS target_professional_name,
            COALESCE(oc.total_offers, 0) AS offer_count,
            COALESCE(oc.pending_offers, 0) AS pending_offer_count,
            EXISTS (SELECT 1 FROM public.reviews r WHERE r.job_id = mj.id) AS has_review,
            conv.id AS conversation_id
        FROM my_jobs mj
        LEFT JOIN public.categories c ON c.id = mj.category_id
        LEFT JOIN public.areas a ON a.id = mj.area_id
        LEFT JOIN public.profiles tp ON tp.id = mj.target_professional_id
        LEFT JOIN public.conversations conv ON conv.job_id = mj.id
        LEFT JOIN LATERAL (
            SELECT
                count(*) FILTER (WHERE o.status IN ('pending', 'accepted'))::int AS total_offers,
                count(*) FILTER (WHERE o.status = 'pending')::int AS pending_offers
            FROM public.offers o
            WHERE o.job_id = mj.id
        ) oc ON true
    ),
    recent_events AS (
        SELECT
            je.id,
            je.job_id,
            je.from_status,
            je.to_status,
            je.actor_id,
            'System'::text AS actor_name,
            je.note,
            je.at,
            mj.title AS job_title
        FROM public.job_events je
        JOIN my_jobs mj ON mj.id = je.job_id
        ORDER BY je.at DESC
        LIMIT 8
    )
    SELECT jsonb_build_object(
        'jobs', COALESCE((
            SELECT jsonb_agg(to_jsonb(jr) ORDER BY jr.created_at DESC)
            FROM job_rows jr
        ), '[]'::jsonb),
        'recent_events', COALESCE((
            SELECT jsonb_agg(to_jsonb(re) ORDER BY re.at DESC)
            FROM recent_events re
        ), '[]'::jsonb)
    );
$$;

COMMENT ON FUNCTION public.customer_overview() IS
    'SECURITY INVOKER single-round-trip Customer Overview query (jobs with counts + 8 most recent events).';

REVOKE EXECUTE ON FUNCTION public.customer_overview() FROM public;
REVOKE EXECUTE ON FUNCTION public.customer_overview() FROM anon;
GRANT EXECUTE ON FUNCTION public.customer_overview() TO authenticated;

-- D2. professional_overview(): matches fetchProfessionalOverviewData() in web/src/lib/pro/queries.ts
CREATE OR REPLACE FUNCTION public.professional_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    WITH me AS (
        SELECT (SELECT auth.uid()) AS uid
    ),
    pro_row AS (
        SELECT
            me.uid AS profile_id,
            COALESCE(NULLIF(p.full_name, ''), 'Professional') AS full_name,
            p.gender,
            COALESCE(NULLIF(p.address, ''), NULLIF(btrim(pp.residential_address), ''), '') AS address,
            pp.avatar_url,
            COALESCE(cd.phone, '') AS phone,
            COALESCE(pp.bio, '') AS bio,
            COALESCE(pp.years_experience, 0) AS years_experience,
            COALESCE(pp.availability, 'available') AS availability,
            COALESCE(pp.verified, false) AS verified,
            COALESCE(pp.status, 'approved') AS status,
            pp.reviewed_at,
            COALESCE(pp.rating_count, 0) AS rating_count,
            COALESCE(pp.avg_rating_bayes, 0) AS avg_rating_bayes,
            COALESCE(pp.xp, 0) AS xp,
            COALESCE(pp.level, 1) AS level,
            p.area_id AS default_area_id,
            COALESCE((
                SELECT jsonb_agg(ps.category_id ORDER BY ps.category_id)
                FROM public.professional_skills ps
                WHERE ps.professional_id = me.uid
            ), '[]'::jsonb) AS category_ids,
            COALESCE((
                SELECT jsonb_agg(pa.area_id ORDER BY pa.area_id)
                FROM public.professional_areas pa
                WHERE pa.professional_id = me.uid
            ), '[]'::jsonb) AS area_ids,
            (
                SELECT jsonb_build_object(
                    'lat', pl.lat,
                    'lng', pl.lng,
                    'base_area_id', pl.base_area_id,
                    'travel_minutes', COALESCE(pl.travel_minutes, 30)
                )
                FROM public.professional_locations pl
                WHERE pl.profile_id = me.uid
            ) AS base_location,
            COALESCE((
                SELECT jsonb_agg(
                    jsonb_build_object(
                        'id', x.id,
                        'professional_id', x.professional_id,
                        'event_type', x.event_type,
                        'xp_delta', x.xp_delta,
                        'xp_after', x.xp_after,
                        'level_before', x.level_before,
                        'level_after', x.level_after,
                        'job_id', x.job_id,
                        'review_id', x.review_id,
                        'rating', x.rating,
                        'job_title', x.job_title,
                        'seen_at', x.seen_at,
                        'created_at', x.created_at
                    )
                    ORDER BY x.created_at DESC
                )
                FROM (
                    SELECT *
                    FROM public.professional_xp_events pxe
                    WHERE pxe.professional_id = me.uid
                    ORDER BY pxe.created_at DESC
                    LIMIT 8
                ) x
            ), '[]'::jsonb) AS recent_xp_events
        FROM me
        LEFT JOIN public.profiles p ON p.id = me.uid
        LEFT JOIN public.professional_profiles pp ON pp.profile_id = me.uid
        LEFT JOIN public.contact_details cd ON cd.profile_id = me.uid
    ),
    my_offers AS (
        SELECT
            o.id,
            o.job_id,
            o.professional_id,
            o.price,
            COALESCE(o.inspection_fee, 0) AS inspection_fee,
            o.eta_minutes,
            o.message,
            o.status,
            o.created_at,
            o.counter_price,
            o.counter_inspection_fee,
            o.counter_message,
            o.counter_at,
            o.counter_status,
            COALESCE(j.title, 'Customer job') AS job_title,
            COALESCE(j.status, 'Closed') AS job_status,
            CASE WHEN j.urgency = 'urgent' THEN 'urgent' ELSE 'normal' END AS job_urgency,
            COALESCE(c.name, 'General') AS category_name,
            COALESCE(a.name, 'Lahore') AS area_name
        FROM me
        JOIN public.offers o ON o.professional_id = me.uid
        LEFT JOIN public.jobs j ON j.id = o.job_id
        LEFT JOIN public.categories c ON c.id = j.category_id
        LEFT JOIN public.areas a ON a.id = j.area_id
        ORDER BY o.created_at DESC
        LIMIT 100
    ),
    open_jobs AS (
        SELECT
            j.id,
            j.customer_id,
            j.title,
            j.description,
            j.category_id,
            j.area_id,
            j.approx_lat,
            j.approx_lng,
            j.budget_min,
            j.budget_max,
            CASE WHEN j.urgency = 'urgent' THEN 'urgent' ELSE 'normal' END AS urgency,
            j.status,
            j.target_professional_id,
            j.preferred_date,
            (j.target_professional_id = me.uid) AS is_direct_request,
            j.expires_at,
            j.created_at,
            j.updated_at,
            COALESCE(c.name, 'General') AS category_name,
            COALESCE(a.name, 'Lahore') AS area_name,
            COALESCE(NULLIF(split_part(TRIM(COALESCE(cp.full_name, '')), ' ', 1), ''), 'Customer') AS customer_first_name,
            COALESCE((
                SELECT jsonb_build_object(
                    'id', mo.id,
                    'job_id', mo.job_id,
                    'professional_id', mo.professional_id,
                    'price', mo.price,
                    'inspection_fee', mo.inspection_fee,
                    'eta_minutes', mo.eta_minutes,
                    'message', mo.message,
                    'status', mo.status,
                    'created_at', mo.created_at,
                    'job_title', j.title,
                    'job_status', j.status,
                    'job_urgency', CASE WHEN j.urgency = 'urgent' THEN 'urgent' ELSE 'normal' END,
                    'category_name', COALESCE(c.name, 'General'),
                    'area_name', COALESCE(a.name, 'Lahore')
                )
                FROM my_offers mo
                WHERE mo.job_id = j.id
                LIMIT 1
            ) AS my_offer,
            '[]'::jsonb AS images
        FROM me
        JOIN public.jobs j
          ON j.status IN ('Open', 'Offers received')
         AND j.customer_id <> me.uid
         AND (j.target_professional_id IS NULL OR j.target_professional_id = me.uid)
         AND (j.expires_at IS NULL OR j.expires_at > now())
        LEFT JOIN public.categories c ON c.id = j.category_id
        LEFT JOIN public.areas a ON a.id = j.area_id
        LEFT JOIN public.profiles cp ON cp.id = j.customer_id
        ORDER BY j.created_at DESC
        LIMIT 80
    ),
    open_job_counts AS (
        SELECT joc.job_id, joc.offer_count::int AS active_offer_count
        FROM public.job_offer_counts(
            ARRAY(SELECT id FROM open_jobs)
        ) joc
    ),
    open_jobs_enriched AS (
        SELECT
            oj.*,
            COALESCE(ojc.active_offer_count, 0) AS active_offer_count
        FROM open_jobs oj
        LEFT JOIN open_job_counts ojc ON ojc.job_id = oj.id
    ),
    assigned AS (
        SELECT
            j.id,
            j.customer_id,
            j.title,
            j.description,
            j.category_id,
            j.area_id,
            j.budget_min,
            j.budget_max,
            CASE WHEN j.urgency = 'urgent' THEN 'urgent' ELSE 'normal' END AS urgency,
            j.status,
            j.assigned_professional_id,
            j.expires_at,
            j.work_started_at,
            j.professional_marked_done_at,
            j.created_at,
            j.updated_at,
            COALESCE(c.name, 'General') AS category_name,
            COALESCE(a.name, 'Lahore') AS area_name,
            COALESCE(NULLIF(cp.full_name, ''), 'Customer') AS customer_name,
            acc.price AS agreed_price,
            acc.inspection_fee AS agreed_inspection_fee,
            acc.eta_minutes AS agreed_eta_minutes,
            EXISTS (SELECT 1 FROM public.reviews r WHERE r.job_id = j.id) AS has_review,
            conv.id AS conversation_id
        FROM me
        JOIN public.jobs j ON j.assigned_professional_id = me.uid
        LEFT JOIN public.categories c ON c.id = j.category_id
        LEFT JOIN public.areas a ON a.id = j.area_id
        LEFT JOIN public.profiles cp ON cp.id = j.customer_id
        LEFT JOIN public.conversations conv ON conv.job_id = j.id
        LEFT JOIN LATERAL (
            SELECT o.price, o.inspection_fee, o.eta_minutes
            FROM public.offers o
            WHERE o.job_id = j.id
              AND o.professional_id = me.uid
              AND o.status = 'accepted'
            LIMIT 1
        ) acc ON true
        ORDER BY j.updated_at DESC
        LIMIT 100
    ),
    reviews_data AS (
        SELECT r.rating
        FROM me
        JOIN public.reviews r ON r.professional_id = me.uid
        LIMIT 500
    )
    SELECT jsonb_build_object(
        'profile', COALESCE((SELECT to_jsonb(pr) FROM pro_row pr), '{}'::jsonb),
        'opportunities', COALESCE((
            SELECT jsonb_agg(to_jsonb(oj))
            FROM open_jobs_enriched oj
        ), '[]'::jsonb),
        'offers', COALESCE((
            SELECT jsonb_agg(to_jsonb(mo))
            FROM my_offers mo
        ), '[]'::jsonb),
        'assigned_jobs', COALESCE((
            SELECT jsonb_agg(to_jsonb(aj))
            FROM assigned aj
        ), '[]'::jsonb),
        'review_ratings', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('rating', rd.rating))
            FROM reviews_data rd
        ), '[]'::jsonb)
    );
$$;

COMMENT ON FUNCTION public.professional_overview() IS
    'SECURITY INVOKER single-round-trip Professional Overview query returning profile, open opportunities, offers, assigned jobs, and ratings for client/SSR analytics.';

REVOKE EXECUTE ON FUNCTION public.professional_overview() FROM public;
REVOKE EXECUTE ON FUNCTION public.professional_overview() FROM anon;
GRANT EXECUTE ON FUNCTION public.professional_overview() TO authenticated;
