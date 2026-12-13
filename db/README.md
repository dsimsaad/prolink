# ProLink Database Architecture (`db/`)

## Purpose
This directory contains the authoritative PostgreSQL database schema, helper functions, Row Level Security (RLS) policies, seed datasets, and policy validation test scripts for ProLink on Supabase.

---

## 1. Migration & Script Run Order

All SQL scripts must be executed in the **Supabase Dashboard $\rightarrow$ SQL Editor** in the following sequence:

| Order | File Path | Type | Purpose |
| :---: | :--- | :--- | :--- |
| **1** | [`db/migrations/001_core_schema.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/001_core_schema.sql) | DDL Migration | Creates 15 core tables, check constraints, foreign keys, and performance indexes. |
| **2** | [`db/migrations/002_functions_triggers.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/002_functions_triggers.sql) | Logic Migration | Auth signup triggers, column security guards, review validator, and Bayesian rating updates. |
| **3** | [`db/migrations/003_rls.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/003_rls.sql) | Security Migration | Enables RLS on all tables, defines client/admin policies, and configures Realtime. |
| **4** | [`db/migrations/004_google_onboarding.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/004_google_onboarding.sql) | Legacy Migration | *(Superseded by 005)* Added onboarding flag and RPC for Google OAuth. Safe to run before 005. |
| **5** | [`db/migrations/005_dual_role_professional_applications.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/005_dual_role_professional_applications.sql) | Dual-Role Migration | Migrates account roles to unified `user` / `admin`, adds application review lifecycle, drops legacy 004 onboarding objects, adds application RPCs, safety triggers, and RLS updates. |
| **6** | [`db/migrations/006_admin_portal.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/006_admin_portal.sql) | Admin Portal Migration | Adds `profiles` suspension fields, `admin_actions` audit table, `reports` moderation table, `job_events.note`, admin RPCs, disputed-only chat privacy policy, and admin indexes. |
| **7** | [`db/migrations/007_professional_multistep_application.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/007_professional_multistep_application.sql) | Professional Onboarding | Extends `professional_profiles` with personal/preference fields and adds `submit_professional_application(...)`. |
| **8** | [`db/migrations/008_admin_user_emails.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/008_admin_user_emails.sql) | Admin Helper Migration | Adds `admin_get_user_emails(uuid[])` for administrator directory lookup. |
| **9** | [`db/migrations/009_pakistani_mobile_phone_constraint.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/009_pakistani_mobile_phone_constraint.sql) | Constraint Migration | Enforces 11-digit Pakistani mobile format (`03XXXXXXXXX`) on `contact_details.phone`. |
| **10** | [`db/migrations/010_customer_dashboard.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/010_customer_dashboard.sql) | Customer Dashboard Migration | Adds `protect_notification_columns()` trigger so clients only update `read_at`, indexes `jobs(customer_id, created_at desc)` and `offers(job_id, status)`, and sets a 7-day default on `jobs.expires_at`. |
| **11** | [`db/migrations/011_customer_job_mutations.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/011_customer_job_mutations.sql) | Customer Resilience Policies | Adds RLS policies allowing authenticated customers to manage their own jobs, offers, conversations, and reviews directly when the C# engine is offline. |
| **12** | [`db/migrations/012_align_contact_details_phone_constraint.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/012_align_contact_details_phone_constraint.sql) | Constraint Alignment | Aligns `contact_details` Pakistani mobile phone constraint across roles. |
| **13** | [`db/migrations/013_professional_dashboard.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/013_professional_dashboard.sql) | Professional Dashboard Migration | Adds `jobs.work_started_at` and `jobs.professional_marked_done_at`, tightens `jobs_select_authorized`, adds `job_offer_counts`, `update_my_professional_profile`, and `my_professional_stats`, and creates professional indexes. |
| **14** | [`db/migrations/014_profession_other_and_phone_format.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/014_profession_other_and_phone_format.sql) | Profession & Phone Format | Adds the `Others` category and replaces the carrier-prefix phone constraint with `0` followed by exactly 10 digits. |
| **15** | [`db/migrations/015_maps_and_locations.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/015_maps_and_locations.sql) | Maps & Locations | Adds `service_area`, coordinate helpers (`haversine_km`, `is_in_service_area`, `snap_to_area`, `round_to_grid`), `jobs.approx_lat`/`approx_lng`, private `job_locations` & `professional_locations` tables with bounds triggers and SELECT-only RLS (`can_see_job_location`), and `admin_jobs_by_area`. |
| **16** | [`db/migrations/016_direct_professional_requests.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/016_direct_professional_requests.sql) | Direct Professional Requests | Adds `jobs.target_professional_id` and `preferred_date`, `professional_profiles.starting_price`, directory stats & popular public jobs RPCs, and direct job request notifications. |
| **17** | [`db/migrations/017_customer_job_delete_policy.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/017_customer_job_delete_policy.sql) | Customer Job Delete Policy | Allows customers to delete their unconfirmed/cancelled/expired jobs via RLS. |
| **18** | [`db/migrations/018_professional_offer_insert_policy.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/018_professional_offer_insert_policy.sql) | Professional Offer Insert Policy | Allows approved, non-suspended professionals to insert pending offers directly under RLS. |
| **19** | [`db/migrations/019_admin_notifications_and_mark_read.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/019_admin_notifications_and_mark_read.sql) | Admin Notifications & Mark Read | Adds notification triggers and mark-read helpers for admin/portal actions. |
| **20** | [`db/migrations/020_job_opportunity_and_admin_announcements.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/020_job_opportunity_and_admin_announcements.sql) | Job Opportunity & Announcements | Adds opportunity notification RPC and `admin_announcements` table/policies. |
| **21** | [`db/migrations/021_offer_received_notification_rpc.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/021_offer_received_notification_rpc.sql) | Offer Received Notification RPC | Adds `notify_offer_received` RPC for Supabase fallback offer submissions. |
| **22** | [`db/migrations/022_in_app_chat.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/022_in_app_chat.sql) | In-App Chat Module | Extends `messages` and `conversations`, adds `message_reactions`, 7 chat RPCs, Realtime private-channel broadcast triggers + `realtime.messages` RLS policies, and the private `chat-attachments` storage bucket & policies. |
| **23** | `db/migrations/023_counter_offers.sql` | Counter-Offers | Adds counter-offer fields on `offers` and RPCs for customer counter-offers and pro responses. |
| **24** | `db/migrations/024_pro_cancel_job.sql` | Job Cancellation | Adds `pro_cancel_job` SECURITY DEFINER RPC for assigned jobs. |
| **25** | `db/migrations/025_pro_job_lifecycle_rpcs.sql` | Pro Lifecycle RPCs | Adds `pro_start_job`, `pro_mark_job_done`, and `pro_dispute_job` RPCs. |
| **26** | `db/migrations/026_lock_completed_job_chat.sql` | Completed Chat Lock | Prevents new messages on Completed jobs while preserving read-only history. |
| **27** | `db/migrations/027_marketplace_insights_rpc.sql` | Marketplace Insights | Adds anonymized `get_marketplace_insights_snapshot` RPC. |
| **28** | `db/migrations/028_profile_gender.sql` | Shared Gender | Moves `gender` to `public.profiles` across Hire/Work portals and RPCs. |
| **29** | `db/migrations/029_customer_profile_address.sql` | Shared Address | Adds `public.profiles.address` for shared Hire/Work completeness. |
| **30** | `db/migrations/030_profile_preferences.sql` | Account Preferences | Stores per-account `preferred_language` (`en` / `ur`) and active portal mode. |
| **31** | `db/migrations/031_favorite_professionals.sql` | Saved Professionals | Adds `favorite_professionals` table and owner RLS policies. |
| **32** | `db/migrations/032_professional_levels_xp.sql` | Pro Levels & XP | Adds `xp`/`level`, `professional_xp_events`, login days, and challenge claim tables + triggers. |
| **33** | `db/migrations/033_public_landing_professionals_rpc.sql` | Public Pro Directory | Adds `get_public_landing_professionals()` privacy-safe search RPC. |
| **34** | `db/migrations/034_ensure_job_conversation_rpc.sql` | Auto Conversation | Ensures 1-on-1 conversation rows on assignment and `ensure_job_conversation()` RPC. |
| **35** | `db/migrations/035_job_images.sql` | Job Images Storage | Adds `jobs.images`, private `job-images` storage bucket, and `can_see_job_image()`. |
| **36** | `db/migrations/036_chat_voice_messages.sql` | Chat Voice Notes | Allows audio voice attachments in `chat-attachments` and `send_message`. |
| **37** | `db/migrations/037_auto_award_challenges_xp.sql` | Auto-Award XP | Automatically syncs challenge XP rewards on job completion, reviews, offers, and logins. |
| **38 (Draft)** | [`db/migrations/038_performance_indexes_rls_and_overviews.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/038_performance_indexes_rls_and_overviews.sql) | Performance Draft | **DRAFT FOR HUMAN REVIEW:** Adds 17 missing composite/partial/participant indexes, wraps RLS `auth.uid()`/`is_admin()`/`is_approved_professional()` in `(SELECT ...)` InitPlans, optimizes `my_conversations`/`unread_message_count`/`get_public_landing_professionals`, and adds `customer_overview()` & `professional_overview()`. |
| **39** | [`db/migrations/039_disable_review_received_notifications.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/039_disable_review_received_notifications.sql) | Privacy Migration | Disables review_received notifications to preserve anonymous review privacy. |
| **40** | [`db/migrations/040_notification_target_role.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/040_notification_target_role.sql) | Notification Scoping | Adds `notifications.target_role`, backfill trigger, and role-scoped read RPCs. |
| **41 (Draft)** | [`db/migrations/041_insights_anomalies_and_segments.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/041_insights_anomalies_and_segments.sql) | Insights Tables & RPC | **DRAFT FOR HUMAN REVIEW:** Adds `anomaly_flags`, `admin_review_anomaly_flag`, and `insight_snapshots` with admin-only RLS and audit logging. |
| **Perf** | [`db/perf/explain.sql`](file:///c:/Users/DELL/.gemini/antigravity/scratch/prolink-work/db/perf/explain.sql) | Read-Only EXPLAIN | Safe `BEGIN; ... ROLLBACK;` `EXPLAIN (ANALYZE, BUFFERS)` suite for heavy query shapes (see `db/perf/README.md`). |
| **39 (Seed)** | [`db/seed/001_categories_areas.sql`](file:///Users/mrcom/Documents/prolink/db/seed/001_categories_areas.sql) | Seed Data | Seeds 8 standard trade categories, 12 placeholder areas, and graph travel edges. |
| **24** | [`db/seed/002_admin_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/002_admin_demo_data.sql) | Demo Seed Data | *(Development Only)* Populates 24 demo users (`@example.invalid`), 12 approved pros, 3 pending & 1 rejected application, 40 jobs across all statuses over 30 days, offers, chats, reviews, 3 disputed jobs, 6 reports, and audit entries. |
| **25** | [`db/seed/003_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/003_customer_demo_data.sql) | Customer Demo Data | *(Development Only)* Populates 8 jobs across statuses, 9 offers, `job_events`, `conversations`, a review, and notifications for a single test customer email. Requires `002_admin_demo_data.sql`. |
| **26** | [`db/seed/004_professional_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/004_professional_demo_data.sql) | Professional Demo Data | *(Development Only)* Populates 12 jobs owned by Demo customers, 12 offers across statuses (`pending`, `rejected`, `withdrawn`, `accepted`), `Assigned` / `In progress` (including marked done) / `Completed` jobs, reviews, `job_events`, and notifications for a single approved test professional email. Requires `002_admin_demo_data.sql`. |
| **27** | [`db/seed/005_chat_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/005_chat_demo_data.sql) | In-App Chat Demo Data | *(Development Only)* Populates 41 realistic messages across 3 Assigned / In progress conversations (replies, reactions, edit, soft delete, image-only metadata, unread counts) for test customer and professional emails. |
| **28** | [`db/tests/rls_tests.sql`](file:///Users/mrcom/Documents/prolink/db/tests/rls_tests.sql) | Verification | Transactional test suite (auto-rolled back) verifying RLS policies, trigger guards, dual-role workflows, admin portal functions, customer dashboard isolation, professional dashboard RPCs, geo/location rules, chat RPC/RLS rules, and anomaly/snapshot RLS rules (Tests 1–67). |
| **Cleanup (Chat)** | [`db/seed/996_remove_chat_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/996_remove_chat_demo_data.sql) | Chat Demo Cleanup | Removes only the demo messages/reactions inserted by `005_chat_demo_data.sql` and refreshes conversation previews. |
| **Cleanup (Pro)** | [`db/seed/997_remove_professional_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/997_remove_professional_demo_data.sql) | Professional Demo Cleanup | Removes only the records inserted by `004_professional_demo_data.sql`. |
| **Cleanup (Customer)** | [`db/seed/998_remove_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/998_remove_customer_demo_data.sql) | Customer Demo Cleanup | Removes only the records inserted by `003_customer_demo_data.sql`. |
| **Cleanup (Admin)** | [`db/seed/999_remove_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/999_remove_demo_data.sql) | Demo Cleanup | Removes all records inserted by `002_admin_demo_data.sql`. |

---

## 2. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1-to-1 (auth.users)"
    PROFILES ||--o| CONTACT_DETAILS : "1-to-1 private phone"
    PROFILES ||--o| PROFESSIONAL_PROFILES : "1-to-1 pro application/extension"
    AREAS ||--o{ PROFILES : "home area"
    
    CATEGORIES ||--o{ CATEGORIES : "parent_id"
    CATEGORIES ||--o{ PROFESSIONAL_SKILLS : "categorized"
    PROFESSIONAL_PROFILES ||--o{ PROFESSIONAL_SKILLS : "has skills"
    
    AREAS ||--o{ AREA_EDGES : "from_area / to_area (Dijkstra)"
    AREAS ||--o{ PROFESSIONAL_AREAS : "served by"
    PROFESSIONAL_PROFILES ||--o{ PROFESSIONAL_AREAS : "serves area"
    
    PROFILES ||--o{ JOBS : "customer posts"
    CATEGORIES ||--o{ JOBS : "job category"
    AREAS ||--o{ JOBS : "job location"
    PROFILES ||--o{ JOBS : "assigned professional"
    
    JOBS ||--o{ OFFERS : "receives offers"
    PROFILES ||--o{ OFFERS : "professional bids"
    
    JOBS ||--o| CONVERSATIONS : "1-to-1 active chat"
    PROFILES ||--o{ CONVERSATIONS : "customer / pro"
    CONVERSATIONS ||--o{ MESSAGES : "contains messages"
    PROFILES ||--o{ MESSAGES : "sender"
    
    JOBS ||--o| REVIEWS : "1-to-1 completed review"
    PROFILES ||--o{ REVIEWS : "reviewer / professional"
    
    PROFILES ||--o{ NOTIFICATIONS : "receives alerts"
    JOBS ||--o{ JOB_EVENTS : "state audit log"
    PROFILES ||--o{ ADMIN_ACTIONS : "admin actor"
    PROFILES ||--o{ REPORTS : "reporter / target / resolver"
    JOBS ||--o{ REPORTS : "reported job"

    PROFILES {
        uuid id PK
        text role "user | admin"
        text full_name
        bigint area_id FK
        boolean is_suspended
        text suspended_reason
        timestamptz suspended_at
        timestamptz created_at
        timestamptz updated_at
    }

    CONTACT_DETAILS {
        uuid profile_id PK, FK
        text phone
    }

    PROFESSIONAL_PROFILES {
        uuid profile_id PK, FK
        text bio
        int years_experience
        text status "pending | approved | rejected | suspended"
        boolean verified "follows status"
        text availability "available | busy | offline"
        timestamptz applied_at
        timestamptz reviewed_at
        uuid reviewed_by FK
        text review_note
        numeric response_rate
        int rating_count
        int rating_sum
        numeric avg_rating_bayes
        timestamptz updated_at
    }

    CATEGORIES {
        bigint id PK
        text name UK "case-insensitive unique"
        bigint parent_id FK
        boolean is_active
    }

    AREAS {
        bigint id PK
        text name UK
        numeric lat
        numeric lng
    }

    AREA_EDGES {
        bigint from_area PK, FK
        bigint to_area PK, FK
        int minutes
    }

    JOBS {
        uuid id PK
        uuid customer_id FK
        text title
        text description
        bigint category_id FK
        bigint area_id FK
        numeric budget_min
        numeric budget_max
        text urgency "normal | urgent"
        text status "Draft | Open | Offers received | Assigned | In progress | Completed | Cancelled | Expired | Disputed"
        uuid assigned_professional_id FK
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }

    OFFERS {
        uuid id PK
        uuid job_id FK
        uuid professional_id FK
        numeric price
        numeric inspection_fee
        int eta_minutes
        text message
        text status "pending | accepted | rejected | withdrawn"
        timestamptz created_at
        timestamptz updated_at
    }

    CONVERSATIONS {
        uuid id PK
        uuid job_id UK, FK
        uuid customer_id FK
        uuid professional_id FK
        bigint customer_last_read_seq
        bigint professional_last_read_seq
        bigint last_message_seq
        timestamptz last_message_at
        uuid last_message_sender_id FK
        text last_message_preview
        timestamptz created_at
    }

    MESSAGES {
        uuid id PK
        bigint seq "identity"
        uuid conversation_id FK
        uuid sender_id FK
        uuid client_id "unique per conversation"
        uuid reply_to_id FK
        text body
        jsonb attachments
        timestamptz edited_at
        timestamptz deleted_at
        timestamptz created_at
    }

    MESSAGE_REACTIONS {
        uuid message_id PK, FK
        uuid user_id PK, FK
        text emoji PK
        timestamptz created_at
    }

    REVIEWS {
        uuid id PK
        uuid job_id UK, FK
        uuid reviewer_id FK
        uuid professional_id FK
        int rating "1 to 5"
        text comment
        timestamptz created_at
    }

    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        text type
        jsonb payload
        timestamptz read_at
        timestamptz created_at
    }

    JOB_EVENTS {
        uuid id PK
        uuid job_id FK
        text from_status
        text to_status
        uuid actor_id FK
        text note
        timestamptz at
    }

    ADMIN_ACTIONS {
        uuid id PK
        uuid admin_id FK
        text action
        text target_type
        text target_id
        jsonb details
        timestamptz created_at
    }

    REPORTS {
        uuid id PK
        uuid reporter_id FK
        uuid target_user_id FK
        uuid target_job_id FK
        text reason
        text details
        text status "open | reviewing | resolved | dismissed"
        text resolution_note
        uuid resolved_by FK
        timestamptz resolved_at
        timestamptz created_at
    }
```

---

## 3. The Dual-Role & Admin Governance Model

1. **Unified User Accounts**: Every registered user has `profiles.role = 'user'`. All users can post jobs, compare quotes, and hire professionals.
2. **Applying as a Professional**: Any user account can apply to offer professional services via `apply_as_professional(...)`, creating a `professional_profiles` record with `status = 'pending'`.
3. **Application Review & Approval**: Only an administrator (`profiles.role = 'admin'`) can approve, reject, or suspend an application via `review_professional_application(...)`.
4. **Account Suspension**: Administrators can suspend or unsuspend user accounts via `admin_set_user_suspended(...)`. A suspended user (`profiles.is_suspended = true`) returns `false` from `is_approved_professional(uid)` and is signed out on login.
5. **Audit Trail**: Every administrative mutation writes an immutable record to `public.admin_actions`.

---

## 4. Database Functions & RPC Signatures

### 1. `public.apply_as_professional`
```sql
apply_as_professional(
    p_bio text,
    p_years int,
    p_category_ids bigint[],
    p_area_ids bigint[],
    p_phone text
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated`.
- **Behavior**: Validates bio (30–1,000 chars), experience (0–60), categories (1–5 active), areas (1–12), and phone (10–15 digits). Inserts or resets a `'rejected'` application to `'pending'`, replaces skills and areas, and upserts `contact_details(phone)`.

### 2. `public.review_professional_application`
```sql
review_professional_application(
    p_professional_id uuid,
    p_decision text,
    p_note text
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Validates `p_decision IN ('approved', 'rejected', 'suspended')`, requires a note when rejecting or suspending, prevents self-review, updates `professional_profiles`, inserts a notification for the applicant, and records an audit entry via `log_admin_action`.

### 3. `public.admin_set_user_suspended`
```sql
admin_set_user_suspended(
    p_user_id uuid,
    p_suspended boolean,
    p_reason text DEFAULT NULL
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Requires a non-empty reason when `p_suspended = true`. Prevents an admin from suspending themselves or another admin. Updates `profiles.is_suspended`, `suspended_reason`, and `suspended_at`, and writes to `admin_actions`.

### 4. `public.admin_create_category` & `public.admin_update_category`
```sql
admin_create_category(
    p_name text,
    p_parent_id bigint DEFAULT NULL
) RETURNS bigint

admin_update_category(
    p_id bigint,
    p_name text,
    p_is_active boolean
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Validates trimmed category name length (2 to 60 characters), enforces case-insensitive uniqueness, inserts or updates `public.categories`, and logs to `admin_actions`.

### 5. `public.admin_resolve_report`
```sql
admin_resolve_report(
    p_report_id uuid,
    p_status text,
    p_note text DEFAULT NULL
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Validates `p_status IN ('reviewing', 'resolved', 'dismissed')`, requires a non-empty note for `'resolved'` and `'dismissed'`, updates `public.reports`, and logs to `admin_actions`.

### 6. `public.admin_overview`
```sql
admin_overview() RETURNS jsonb
```
- **Security**: `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Returns a JSON summary containing `total_users`, `new_users_last_7_days`, `professionals_by_status`, `jobs_by_status`, `jobs_last_7_days`, `open_reports`, `disputed_jobs`, and `pending_applications`.

### 7. `public.admin_jobs_by_day`
```sql
admin_jobs_by_day(
    p_days int DEFAULT 30
) RETURNS TABLE(day date, job_count bigint)
```
- **Security**: `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_admin()`).
- **Behavior**: Accepts `p_days` between 1 and 60 and returns one row per calendar day (including days with zero jobs).

### 8. `public.log_admin_action` (Internal)
```sql
log_admin_action(
    p_action text,
    p_target_type text,
    p_target_id text,
    p_details jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Execution is revoked from `public`, `anon`, and `authenticated`; invoked only by internal `SECURITY DEFINER` admin functions.

### 9. `public.is_approved_professional` & `public.is_admin`
```sql
is_approved_professional(uid uuid) RETURNS boolean
is_admin() RETURNS boolean
```
- `is_approved_professional(uid)` returns `true` only if `professional_profiles.status = 'approved'` AND `profiles.is_suspended = false`.
- `is_admin()` returns `true` if the current user (`auth.uid()`) has `profiles.role = 'admin'`.

### 10. `public.job_offer_counts`
```sql
job_offer_counts(
    p_job_ids uuid[]
) RETURNS TABLE(job_id uuid, offer_count bigint)
```
- **Security**: `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_approved_professional(auth.uid())`).
- **Behavior**: Returns `(job_id, offer_count)` counting only `'pending'` and `'accepted'` offers on the requested jobs, without exposing other professionals' identities or bid amounts.

### 11. `public.update_my_professional_profile`
```sql
update_my_professional_profile(
    p_bio text,
    p_years int,
    p_availability text,
    p_category_ids bigint[],
    p_area_ids bigint[],
    p_phone text
) RETURNS void
```
- **Security**: `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_approved_professional(auth.uid())`).
- **Behavior**: Validates bio (`30–1000` chars), years (`0–60`), availability (`'available'`, `'busy'`, `'offline'`), active categories (`1–5`), areas (`1–12`), and Pakistani mobile phone (`03XXXXXXXXX`). Atomically updates `professional_profiles`, replaces `professional_skills` and `professional_areas`, and upserts `contact_details` without touching `status`, `verified`, or rating columns.

### 12. `public.my_professional_stats`
```sql
my_professional_stats() RETURNS jsonb
```
- **Security**: `STABLE`, `SECURITY DEFINER`, `SET search_path = ''`. Granted to `authenticated` (enforces `public.is_approved_professional(auth.uid())`).
- **Behavior**: Returns JSON containing `offers_sent`, `offers_accepted`, `acceptance_rate` (`null` when no offers), `active_jobs`, `completed_jobs`, `reviews_count`, `average_rating` (`null` when none), `agreed_value_completed` (sum of accepted offer prices on completed jobs — quoted value, not tracked payments), and `offers_per_week` (last 8 weeks including zero-count weeks).

### 13. Location & Geo Helpers (`015_maps_and_locations.sql`)
- `public.haversine_km(lat1, lng1, lat2, lng2)`: Great-circle distance in km (`IMMUTABLE`, `STRICT`).
- `public.is_in_service_area(p_lat, p_lng)`: Checks bounds against the single-row `public.service_area` table.
- `public.snap_to_area(p_lat, p_lng)`: Nearest named area ID by Haversine distance (ties to lower ID; `NULL` when empty).
- `public.round_to_grid(p_value, p_step DEFAULT 0.01)`: Grid cell centre (`numeric(8,5)`).
- `public.can_see_job_location(p_job_id)`: `SECURITY DEFINER`, returns true for the job customer, admin, or assigned professional after offer acceptance (`Assigned`, `In progress`, `Completed`, `Disputed`).
- `public.admin_jobs_by_area(p_days DEFAULT 30)`: `SECURITY DEFINER`, admin-only RPC returning area coordinates and job counts over the last `p_days` days including zero-count areas.

### 14. In-App Chat RPCs (`022_in_app_chat.sql`)
- `public.send_message(p_conversation_id, p_client_id, p_body, p_reply_to, p_attachments)`: `SECURITY DEFINER`, idempotent (`client_id`), validates participant/job status/attachments (`chat-attachments` storage check), enforces `20/min` & `300/hr` rate limits, updates `conversations` summary, emits throttled `new_message` notifications.
- `public.edit_message(p_message_id, p_body)`: `SECURITY DEFINER`, allows editing own non-deleted message within 15 minutes when job is not `Disputed`.
- `public.delete_message(p_message_id)`: `SECURITY DEFINER`, soft-deletes own message (`deleted_at`, clears text/attachments/reactions) when job is not `Disputed`.
- `public.mark_conversation_read(p_conversation_id, p_up_to_seq)`: `SECURITY DEFINER`, monotonically advances caller's read marker up to `last_message_seq`.
- `public.toggle_reaction(p_message_id, p_emoji)`: `SECURITY DEFINER`, toggles one of the six allowed reactions (`👍`, `❤️`, `😂`, `😮`, `🙏`, `✅`).
- `public.my_conversations(p_limit, p_before_seq)`: `SECURITY INVOKER`, lists caller conversations ordered by `last_message_seq DESC` with unread counts.
- `public.unread_message_count()`: `SECURITY INVOKER`, returns total unread messages across caller conversations.
- Realtime private-channel RLS on `realtime.messages` authorizes `chat:<conversation_uuid>` (participants only) and `inbox:<user_uuid>` (owner `SELECT` only), fed by `realtime.broadcast_changes` and `realtime.send` triggers.

---

## 5. Row Level Security (RLS) Summary for Admin Portal & Locations

| Table | Policy Name | Command | Access Criteria |
| :--- | :--- | :---: | :--- |
| `admin_actions` | `admin_actions_select_admin` | `SELECT` | `public.is_admin()` only. No client write policies exist. |
| `reports` | `reports_insert_own` | `INSERT` | `reporter_id = (SELECT auth.uid())`. |
| `reports` | `reports_select_own_or_admin` | `SELECT` | Reporter (`reporter_id = (SELECT auth.uid())`) or `public.is_admin()`. Updates only via `admin_resolve_report`. |
| `messages` | `messages_select_participants` | `SELECT` | Conversation participants (`customer_id` or `professional_id`), OR `public.is_admin()` **only when the associated job status is `'Disputed'`**. |
| `job_events` | `job_events_select_admin` | `SELECT` | `public.is_admin()`, job customer, or assigned professional. |
| `service_area` | `service_area_read_public` | `SELECT` | Public (`anon`, `authenticated`). No client write policies. |
| `job_locations` | `job_locations_select_authorized` | `SELECT` | `public.can_see_job_location(job_id)` only. Written by C# API only. |
| `professional_locations` | `professional_locations_select_owner_or_admin` | `SELECT` | Owner (`profile_id = (SELECT auth.uid())`) or `public.is_admin()`. Written by C# API only. |

---

## 6. How to Run Migrations, Demo Seeds & Admin Setup

1. **Apply Migrations**:
   - Open the **Supabase SQL Editor**, paste the contents of [`db/migrations/006_admin_portal.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/006_admin_portal.sql) through [`db/migrations/015_maps_and_locations.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/015_maps_and_locations.sql) in order, and click **Run**.
   - Review the single row seeded in `public.service_area` on a map and adjust bounds if needed.
2. **Load Demo Data (Optional, Development Only)**:
   - Confirm [`db/seed/001_categories_areas.sql`](file:///Users/mrcom/Documents/prolink/db/seed/001_categories_areas.sql) has been applied.
   - Run [`db/seed/002_admin_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/002_admin_demo_data.sql) in the SQL Editor.
   - To populate demo jobs for a specific test customer, set `v_customer_email` at the top of [`db/seed/003_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/003_customer_demo_data.sql) and run it.
   - To populate demo jobs, offers, reviews, and notifications for a specific approved test professional, set `v_pro_email` at the top of [`db/seed/004_professional_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/004_professional_demo_data.sql) and run it.
   - To remove only professional demo records later, run [`db/seed/997_remove_professional_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/997_remove_professional_demo_data.sql). To remove only customer demo records, run [`db/seed/998_remove_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/998_remove_customer_demo_data.sql). To remove all admin demo records, run [`db/seed/999_remove_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/999_remove_demo_data.sql).
3. **Create the Administrator Account**:
   - Follow the step-by-step instructions in [`db/ADMIN_SETUP.md`](file:///Users/mrcom/Documents/prolink/db/ADMIN_SETUP.md): register the user via the live site or Supabase Authentication $\rightarrow$ Users $\rightarrow$ Add user, then promote the account in the SQL Editor:
     ```sql
     update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<ADMIN_EMAIL>');
     ```
4. **Run Automated RLS Tests**:
   - Paste [`db/tests/rls_tests.sql`](file:///Users/mrcom/Documents/prolink/db/tests/rls_tests.sql) into the SQL Editor and run it. Check the **Messages** tab to verify that `TEST 1` through `TEST 61` report `PASS` before the transaction rolls back.

### Manual Admin Verification Checklist
- [ ] A non-admin cannot open `/admin` (redirected to `"/"`) or call `/admin` C# API endpoints (`403 Forbidden`).
- [ ] An active admin can open `/admin` and call `/admin` C# API endpoints (`200 OK`).
- [ ] Signing in on `/sign-in` as an admin sends the user directly to `/admin`.
- [ ] Signing in as a suspended user (`profiles.is_suspended = true`) immediately signs the user out and shows a clear suspension message on `/sign-in`.
- [ ] Approving and rejecting professional applications in `/admin/applications` updates `professional_profiles.status` and writes an entry to `admin_actions` (visible in `/admin/audit`).
- [ ] Creating, renaming, activating, and deactivating a category in `/admin/categories` updates `categories` and logs to `admin_actions`.
- [ ] Force-cancelling a job (`/admin/jobs/[id]`) and resolving a dispute (`/admin/disputes/[id]`) update `jobs.status` and atomically write rows to `job_events` (with note) and `admin_actions`.
- [ ] Hammering an `/admin/*` endpoint past the sliding-window rate limit returns `429 Too Many Requests` with a `Retry-After` header.
- [ ] User prefix suggestions (`/admin/users/suggest`) and full-text search (`/admin/users/search`) return sensible ranked matches.
- [ ] Analytics numbers on `/admin/analytics` (funnel, top categories, top areas, jobs per day) match the database counts.
- [ ] Clicking **Reload engine data** on `/admin` calls `POST /admin/engine/reload` and increments the displayed engine state version.

