-- ==============================================================================
-- File: db/perf/explain.sql
-- Purpose: Read-only EXPLAIN (ANALYZE, BUFFERS) diagnostics for ProLink's
--          heaviest query shapes, RPCs, and RLS policies.
-- Usage:   Paste into the Supabase SQL Editor and Run.
--          Wrapped in BEGIN; ... ROLLBACK; so no state persists.
-- ==============================================================================

BEGIN;

-- Resolve real sample UUIDs from your existing dataset without hardcoding credentials or secrets.
DO $$
DECLARE
    v_customer_id uuid;
    v_pro_id uuid;
    v_admin_id uuid;
    v_job_id uuid;
    v_conv_id uuid;
BEGIN
    SELECT j.customer_id INTO v_customer_id FROM public.jobs j LIMIT 1;
    SELECT pp.profile_id INTO v_pro_id FROM public.professional_profiles pp WHERE pp.status = 'approved' LIMIT 1;
    SELECT p.id INTO v_admin_id FROM public.profiles p WHERE p.role = 'admin' LIMIT 1;
    SELECT j.id INTO v_job_id FROM public.jobs j ORDER BY j.created_at DESC LIMIT 1;
    SELECT c.id INTO v_conv_id FROM public.conversations c ORDER BY c.last_message_seq DESC NULLS LAST LIMIT 1;

    v_customer_id := COALESCE(v_customer_id, '11111111-1111-1111-1111-111111111111'::uuid);
    v_pro_id := COALESCE(v_pro_id, v_customer_id);
    v_admin_id := COALESCE(v_admin_id, v_customer_id);

    PERFORM set_config('perf.customer_id', v_customer_id::text, true);
    PERFORM set_config('perf.pro_id', v_pro_id::text, true);
    PERFORM set_config('perf.admin_id', v_admin_id::text, true);
    PERFORM set_config('perf.job_id', COALESCE(v_job_id, gen_random_uuid())::text, true);
    PERFORM set_config('perf.conv_id', COALESCE(v_conv_id, gen_random_uuid())::text, true);
END;
$$;

-- ==============================================================================
-- 1. CUSTOMER QUERIES (Run under Customer JWT + ROLE authenticated)
-- ==============================================================================
SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', current_setting('perf.customer_id')), true);
SET LOCAL ROLE authenticated;

-- 1A. Customer jobs list (/dashboard/jobs, /dashboard fallback)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, customer_id, title, category_id, area_id, status, assigned_professional_id, created_at, updated_at
FROM public.jobs
WHERE customer_id = (SELECT auth.uid())
ORDER BY created_at DESC
LIMIT 100;

-- 1B. Customer job detail offers lookup (/dashboard/jobs/[id])
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, job_id, professional_id, price, inspection_fee, eta_minutes, status, created_at
FROM public.offers
WHERE job_id = current_setting('perf.job_id')::uuid
ORDER BY created_at ASC;

-- 1C. Chat inbox list & total unread count
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.my_conversations(30, NULL);

EXPLAIN (ANALYZE, BUFFERS)
SELECT public.unread_message_count();

-- 1D. Open conversation messages tail
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, seq, conversation_id, sender_id, client_id, reply_to_id, body, attachments, edited_at, deleted_at, created_at
FROM public.messages
WHERE conversation_id = current_setting('perf.conv_id')::uuid
ORDER BY seq DESC
LIMIT 50;

-- 1E. Notifications list & unread badge count
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, user_id, type, payload, read_at, created_at
FROM public.notifications
WHERE user_id = (SELECT auth.uid())
ORDER BY created_at DESC
LIMIT 100;

EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*)
FROM public.notifications
WHERE user_id = (SELECT auth.uid())
  AND read_at IS NULL;

-- 1F. Single-round-trip Customer Overview RPC (available after migration 038)
-- Uncomment after applying migration 038:
-- EXPLAIN (ANALYZE, BUFFERS) SELECT public.customer_overview();

-- ==============================================================================
-- 2. PROFESSIONAL QUERIES (Run under Approved Professional JWT)
-- ==============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', current_setting('perf.pro_id')), true);
SET LOCAL ROLE authenticated;

-- 2A. Professional opportunity feed (/pro/opportunities)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, customer_id, title, category_id, area_id, budget_min, budget_max, urgency, status, target_professional_id, expires_at, created_at
FROM public.jobs
WHERE status IN ('Open', 'Offers received')
  AND customer_id <> (SELECT auth.uid())
ORDER BY created_at DESC
LIMIT 80;

-- 2B. Professional offers list (/pro/offers)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, job_id, professional_id, price, inspection_fee, eta_minutes, status, created_at
FROM public.offers
WHERE professional_id = (SELECT auth.uid())
ORDER BY created_at DESC
LIMIT 100;

-- 2C. Professional assigned jobs list (/pro/jobs)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, customer_id, title, category_id, area_id, status, assigned_professional_id, updated_at, created_at
FROM public.jobs
WHERE assigned_professional_id = (SELECT auth.uid())
ORDER BY updated_at DESC
LIMIT 100;

-- 2D. Single-round-trip Professional Overview RPC (available after migration 038)
-- Uncomment after applying migration 038:
-- EXPLAIN (ANALYZE, BUFFERS) SELECT public.professional_overview();

-- ==============================================================================
-- 3. PUBLIC LANDING DIRECTORY QUERY
-- ==============================================================================
RESET ROLE;
SET LOCAL ROLE anon;

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM public.get_public_landing_professionals();

-- ==============================================================================
-- 4. ADMIN & ENGINE SNAPSHOT QUERIES
-- ==============================================================================
RESET ROLE;
SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', current_setting('perf.admin_id')), true);
SET LOCAL ROLE authenticated;

-- 4A. Admin overview KPIs & moderation queue queries
EXPLAIN (ANALYZE, BUFFERS)
SELECT public.admin_overview();

EXPLAIN (ANALYZE, BUFFERS)
SELECT pp.profile_id, p.full_name, COALESCE(pp.years_experience, 0), pp.applied_at
FROM public.professional_profiles pp
JOIN public.profiles p ON p.id = pp.profile_id
WHERE pp.status = 'pending'
ORDER BY pp.applied_at ASC;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, reason, status, created_at
FROM public.reports
WHERE status IN ('open', 'reviewing')
ORDER BY created_at ASC;

EXPLAIN (ANALYZE, BUFFERS)
SELECT j.id, j.title, COALESCE(a.name, 'Unknown Area'), j.updated_at
FROM public.jobs j
LEFT JOIN public.areas a ON a.id = j.area_id
WHERE j.status = 'Disputed'
ORDER BY j.updated_at ASC;

-- 4B. C# Engine snapshot loaders (executed by ProLink.Api on startup/reload)
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, full_name, created_at
FROM public.profiles
ORDER BY created_at DESC;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, title, description, created_at
FROM public.jobs
ORDER BY created_at DESC;

EXPLAIN (ANALYZE, BUFFERS)
SELECT a.id, a.admin_id, COALESCE(p.full_name, 'Admin'), a.action, a.target_type, a.target_id, a.created_at
FROM public.admin_actions a
LEFT JOIN public.profiles p ON p.id = a.admin_id
ORDER BY a.created_at DESC
LIMIT 5000;

ROLLBACK;
