# ProLink Dual-Role & Professional Application Testing Guide

This checklist details manual and automated verification procedures for the unified account model and dual-role professional application flow implemented in migration `005_dual_role_professional_applications.sql`.

---

## Architecture Overview
- **Unified Account Model**: Every user registers with account authorization `profiles.role = 'user'` (or `'admin'`). There is no role selection during signup. All users can post jobs as customers.
- **Professional Lifecycle**: A user applies to offer professional services via the `/become-professional` route which executes the atomic `apply_as_professional(...)` RPC. The application status resides in `public.professional_profiles.status` (`'pending'`, `'approved'`, `'rejected'`, or `'suspended'`).
- **No Dashboard Route**: There is no `/dashboard`, `/pro`, or separate dashboard portal. All authenticated users land on `"/"` or safe allow-listed `?next=` paths (`"/"` and `"/become-professional"`).

---

## Test Checklist

### 1. Unified Signup (Email & Google OAuth)
* **Goal**: Ensure new users register without a role choice and are provisioned as standard `user` accounts.
* **Steps**:
  1. Navigate to `http://localhost:3000/sign-in?mode=signup` or click **Sign In** on the navbar and switch to the **Sign Up** tab.
  2. Verify:
     - Form has inputs for **Full Name**, **Email Address**, and **Password**.
     - There is **no** role selector, toggle, or customer vs. professional switch.
     - Button reads **Create account**.
  3. Fill in details and click **Create account** (or authenticate with Google).
* **Expected Result**:
  - In `public.profiles`, a new row is created with `role = 'user'`.
  - No `professional_profiles` row is created automatically.
  - Browser redirects directly to `/`.

---

### 2. Backwards-Compatible `?role=professional` Redirect
* **Goal**: Verify legacy links pointing to `/sign-up?role=professional` smoothly guide the user to the professional application.
* **Steps**:
  1. Open an incognito browser window and navigate to `http://localhost:3000/sign-in?mode=signup&role=professional` (or `/sign-up?role=professional`).
  2. Sign in with existing credentials or complete signup for a new account.
* **Expected Result**:
  - The legacy `?role=professional` parameter is automatically detected and mapped to `next=/become-professional`.
  - After successful authentication, the user is redirected straight to `/become-professional`.

---

### 3. Open Redirect Prevention & Strict `?next=` Allow-List
* **Goal**: Prevent open redirect vulnerabilities and navigation to non-existent routes.
* **Steps**:
  1. Test external URL: `http://localhost:3000/sign-in?next=https://malicious.com`
  2. Test scheme-relative URL: `http://localhost:3000/sign-in?next=//malicious.com`
  3. Test non-existent route: `http://localhost:3000/sign-in?next=/dashboard`
  4. Test allow-listed path: `http://localhost:3000/sign-in?next=/become-professional`
* **Expected Result**:
  - Cases 1, 2, and 3 are blocked by `sanitizeNextPath()` and safely fall back to `"/"`.
  - Case 4 is permitted and navigates the authenticated user to `"/become-professional"`.

---

### 4. Navbar & User Menu Behavior
* **Logged-Out Visitor**:
  - Navbar displays: ProLink Logo $\rightarrow$ Nav Links $\rightarrow$ "Become a professional" (outline button) $\rightarrow$ "Sign In" (text link) $\rightarrow$ "Post a Job" (green button).
  - Clicking "Become a professional" opens `/sign-up?next=/become-professional`.
* **Logged-In User (`state: 'none'`)**:
  - "Sign In" link is replaced by the compact User Menu button showing user's initial and name.
  - Clicking the user menu displays a dropdown:
    - User name and "Customer Account" badge.
    - "Become a professional" link (`/become-professional`).
    - "Sign out" button.
  - No links to `/dashboard` or `/profile` exist.
* **Sign Out**:
  - Clicking "Sign out" calls `supabase.auth.signOut()`, resets local auth state, and refreshes the page back to the logged-out view.

---

### 5. Navbar & Landing CTA State Machine
Verify the CTA appearance across professional lifecycle states:
| State | Navbar CTA Button | User Menu Item | Landing Section (above footer) |
|---|---|---|---|
| **logged_out** | "Become a professional" | *N/A (Shows "Sign In")* | Visible ("Grow your work with ProLink") |
| **none** | "Become a professional" | "Become a professional" | Visible ("Grow your work with ProLink") |
| **pending** | *Hidden (No prominent button)* | "Application pending" | *Hidden* |
| **approved** | *Hidden (No prominent button)* | "Professional active" | *Hidden* |
| **rejected** | "Reapply as professional" (amber) | "View application" | Visible with admin feedback quote |
| **suspended** | *Hidden (No prominent button)* | "Account on hold" | *Hidden* |

---

### 6. `/become-professional` Protected Route & Lifecycle Views

#### A. Logged-Out Access
* **Step**: Navigate directly to `http://localhost:3000/become-professional` in a logged-out session.
* **Expected Result**: Server component redirects immediately to `/sign-in?mode=signup&next=/become-professional`.

#### B. Initial Application (`state: 'none'`)
* **Steps**:
  1. Sign in as a user with no professional profile and go to `/become-professional`.
  2. Verify the form fields:
     - Trade Categories: Multi-select pills (Plumbing, Electrical, AC Repair, etc.). Enforces 1 to 5 selections.
     - Coverage Areas: Multi-select pills. Enforces 1 to 12 selections.
     - Years of Experience: Number input (0 to 60).
     - Bio: Textarea with live character counter (enforces 30 to 1,000 characters).
     - Phone: Pre-filled from `contact_details` if available (enforces 10 to 15 digits).
     - Confirmation checkbox: Required before submit.
  3. Fill out valid data and click **Submit application**.
* **Expected Result**:
  - Client invokes `supabase.rpc('apply_as_professional', { p_bio, p_years, p_category_ids, p_area_ids, p_phone })`.
  - Page updates dynamically to the **Under Review** status card.

#### C. Pending Application (`state: 'pending'`)
* **Steps**: Visit `/become-professional` while an application is pending.
* **Expected Result**:
  - Displays calm review card with ⏳ badge: "Your application is being reviewed".
  - Shows summary of submitted trade categories, coverage areas, experience, phone, and submission date.
  - "Return to home" button links back to `"/"`. No edit form is visible.

#### D. Rejected Application & Reapplication (`state: 'rejected'`)
* **Steps**:
  1. Have an admin reject the application with a note (e.g., `"Please provide more details regarding your HVAC certification."`).
  2. Visit `/become-professional` as the user.
* **Expected Result**:
  - Header displays amber warning badge: "Application Needs Update".
  - Reviewer feedback callout renders: `Feedback: "Please provide more details regarding your HVAC certification."`.
  - Form fields are pre-filled with previous inputs (skills, areas, bio, years, phone).
  - Submit button reads **Update and reapply**.
  - Submitting calls `apply_as_professional` RPC, resets status to `'pending'`, and returns to the pending review card.

#### E. Approved Professional (`state: 'approved'`)
* **Steps**: Visit `/become-professional` with an approved account.
* **Expected Result**:
  - Displays celebratory card with green check badge: "You're an approved ProLink professional!".
  - Body text notes: "Your professional tools (job feed, quoting, profile) are coming in the next release. In the meantime, you can continue using ProLink as a customer."
  - "Return to home" button links back to `"/"`.

#### F. Suspended Professional (`state: 'suspended'`)
* **Steps**: Visit `/become-professional` with a suspended account.
* **Expected Result**:
  - Displays notice card with red alert badge: "Professional account on hold".
  - Shows admin note if present and contact instructions for `support@prolink.pk`.

---

## 7. Admin Portal Setup & Verification Guide (`006_admin_portal.sql`)

### A. Database Migration & Demo Data
1. **Run Migration 006**:
   - Open the **Supabase SQL Editor**, paste the contents of `db/migrations/006_admin_portal.sql`, and click **Run**.
2. **Load Demo Data (Development Only)**:
   - Ensure `db/seed/001_categories_areas.sql` has been applied first.
   - Run `db/seed/002_admin_demo_data.sql` in the Supabase SQL Editor to create demo users (`@example.invalid`), 12 approved professionals, 3 pending and 1 rejected application, 40 jobs across all statuses over the last 30 days, offers, conversations, 3 disputed jobs with notes, 6 reports, and initial audit log rows.
3. **Remove Demo Data**:
   - Run `db/seed/999_remove_demo_data.sql` in the Supabase SQL Editor to cleanly delete all demo rows.

### B. Creating the Administrator Account (Steps Only)
1. Register the account on the live site (`/sign-in?mode=signup`) with your chosen email, or in **Supabase Dashboard $\rightarrow$ Authentication $\rightarrow$ Users $\rightarrow$ Add user**.
2. Run the following query in the **Supabase SQL Editor**:
   ```sql
   update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<ADMIN_EMAIL>');
   ```
3. Change or rotate the administrator password before showing the portal to anyone.

### C. Manual Admin Portal Verification Checklist
- [ ] **Non-admin blocked**: A non-admin user cannot open `/admin` (redirected to `"/"`) and receives `403 Forbidden` when calling any `/admin/*` C# API endpoint.
- [ ] **Admin allowed**: An active admin (`profiles.role = 'admin'`, `is_suspended = false`) can access `/admin` and all `/admin/*` endpoints.
- [ ] **Admin post-login redirect**: Signing in on `/sign-in` (email or Google) as an admin sends the user directly to `/admin`.
- [ ] **Admin navigation UI**: When an admin visits public pages (`/`), the user menu displays an **Admin** link (`/admin`) and hides all **Become a professional** prompts.
- [ ] **Suspended account sign-out**: Signing in as a suspended user (`profiles.is_suspended = true`) immediately signs the user out on the server and displays a clear suspension message on `/sign-in`.
- [ ] **Application moderation**: Approving, rejecting (minimum 10-character note), or suspending applications in `/admin/applications` updates the applicant's status and writes an entry to the audit log (`admin_actions`).
- [ ] **Category management**: Creating, renaming, activating, and deactivating a category in `/admin/categories` updates `public.categories` and writes an entry to `admin_actions`.
- [ ] **Force-cancel & dispute resolution**: Force-cancelling a job in `/admin/jobs/[id]` and resolving a disputed job in `/admin/disputes/[id]` transition `jobs.status` (validated by `JobStateMachine`) and atomically write rows to `job_events` (with note) and `admin_actions`.
- [ ] **Dispute chat privacy**: On `/admin/disputes/[id]`, chat messages are visible while the job is `Disputed`, whereas non-disputed job conversations remain private under RLS.
- [ ] **Rate limiting (`429`)**: Sending requests beyond the configured sliding window (`60` requests per `60` seconds by default) returns `429 Too Many Requests` with a `Retry-After` header.
- [ ] **User suggestions & search**: Typing in the search box on `/admin/users` displays prefix suggestions (`GET /admin/users/suggest` via `Trie`) and full-text ranked results (`GET /admin/users/search` via `InvertedIndex` + `MergeSort`).
- [ ] **Analytics accuracy**: Funnel counts, top categories, top areas (`MinHeap.TopK` + `MergeSort`), and daily job counts on `/admin/analytics` match the database records.
- [ ] **Engine reload**: Clicking **Reload engine data** on `/admin` calls `POST /admin/engine/reload`, rebuilds the in-memory indices and caches, and increments the displayed engine state version.

---

## 8. Public Site Redesign & Honest Copy Manual Verification Checklist

### A. Responsive Viewports & Layout Rhythm
- [ ] **Mobile (375px)**:
  - Header displays logo, hamburger button (minimum 44×44px touch target), and clean drawer.
  - Hero headline wraps naturally; eyebrow, subtext, CTA buttons, and badge pills stack neatly without horizontal overflow.
  - Hero image (`/images/home-hero.webp`) scales with rounded corners and the "Example" offer card docks cleanly below the image without obscuring the subject.
  - Popular Services collapses to a single column (1 col); trade cards show distinct icons on soft-tinted tiles with full readability.
  - How It Works connects vertically with numbered brand circles and dotted line connector.
  - Auth pages (`/sign-in`, `/sign-up`, `/become-professional/sign-in`, `/onboarding`) collapse `.auth-visual` gracefully, presenting the form at full usable width.
- [ ] **Tablet (768px)**:
  - Hero adapts to a balanced two-column or stacked layout without awkward whitespace.
  - Popular Services displays a clean 2-column grid.
  - How It Works shows balanced 3-step cards with sample dispatch and quote snippets.
- [ ] **Desktop (1280px+)**:
  - Header displays full navigation with subtle backdrop blur and elevation on scroll (`.is-scrolled`).
  - Desktop "Become a Professional" button maintains exact original brand green (`--forest: #0f6b3e`) and styling.
  - Hero features mint-to-cream gradient, subtle organic SVG accents, and offset background frame.
  - Popular Services grid displays in 3 columns × 2 rows; cards lift subtly on hover (`translateY(-4px)`).
  - Auth visual side panel (`.auth-visual`) renders rich gradient, `/images/auth-craft.webp`, and honest benefit points.

### B. Accessibility, Focus & Motion
- [ ] **Keyboard-only Navigation**: Tab order flows logically across all interactive elements (skip link, header links, hero actions, service cards, footer, forms); visible focus rings appear on all active elements (`:focus-visible`).
- [ ] **Prefers-Reduced-Motion**: When `prefers-reduced-motion: reduce` is enabled in system settings, all animations (floating card, pulse, scroll reveals) immediately disable (`animation: none`, `transition-duration: 0.01ms`).
- [ ] **Color Contrast (WCAG AA)**:
  - Dark forest text (`--ink: #073820`, `--forest-deep: #0a4f30`) on white and mint backgrounds exceeds `10:1` contrast.
  - Secondary teal and amber accent highlights exceed minimum contrast ratios for graphical controls and emphasis.
  - Gradient CTA banners use high-contrast white text (`--on-dark: #ffffff`) and white action buttons with dark forest text (`6.58:1` contrast).

### C. Header States & Navigation
- [ ] **Logged-Out Visitor**: Header displays "Services", "Features", "About", "FAQs", "Contact", "Sign In", and the untouched "Become a Professional" button.
- [ ] **Logged-In Customer**: Header displays user avatar / dropdown with role "Customer", link to Dashboard (`/user`), and Sign Out action.
- [ ] **Logged-In Professional**:
  - `state === "approved"`: Displays "Approved Professional" badge (no "verified" badge).
  - `state === "pending"`: Displays "Application Under Review".
- [ ] **Logged-In Administrator**: Displays "Administrator" badge and direct link to `/admin`.

### D. Honest Copy & Claim Verification
- [ ] **No Unsupported Claims on Public Surfaces**:
  - Hero eyebrow: "Local skilled professionals, in one place" (no "Pakistan's Verified Skilled Artisans Network").
  - Hero badges: "Compare offers before you hire", "Your phone number stays private until you accept an offer", "Mark a job urgent to be matched first" (no CNIC/biometric/4.9 claims).
  - Single hero example card: Labelled "Example" with sample PKR pricing, inspection fee, arrival time; zero ratings, zero job counts.
  - Services: Exactly 8 categories strictly matching `db/seed/001_categories_areas.sql` in order (`Plumbing`, `Electrical`, `Painting`, `Carpentry`, `AC repair and installation`, `Masonry`, `Home cleaning`, `Appliance repair`).
  - Trust section: "Reviewed before they offer services", "Private by default", "Transparent Pricing" (no police/NADRA/escrow/guarantee wording).
  - About page: Honest facts card ("Pilot city: Lahore", "Offers you can compare", "Phone numbers stay private until you accept") replacing fake stats.
  - Footer: Displays project disclosure: *"ProLink is a university semester project. Some features are still in development. Sample content is for demonstration only."*
  - Auth & Onboarding: Free of fake testimonials ("Khurram Abbas"), fake ratings ("4.92 / 5"), and unused lab technician image (`hero-technician.jpg`).

---

## 9. Network Integration & Contact Desk Verification Checklist

### A. Live Status Page (`/status`)
- [ ] **With `NEXT_PUBLIC_STATUS_FEED_URL` unset (Vercel Production Default)**:
  - Navigate to `http://localhost:3000/status`.
  - Verify the browser makes **zero** WebSocket connection attempts (check Network tab $\rightarrow$ WS filter).
  - Status badge shows `Demo only`.
  - Informational text clearly states: *"The live feed is available in the local demo only."*
  - No `127.0.0.1` or `ws://` addresses appear anywhere in the UI.
- [ ] **With `NEXT_PUBLIC_STATUS_FEED_URL="ws://127.0.0.1:9099"` set (Local Demo)**:
  - Run `python network/status_feed.py`.
  - Open `/status`: badge displays `● Connected`.
  - Up to 50 latest events are shown in the "Demo events" section with clean `from_status → to_status` and timestamp.
  - Stop the Python server (`Ctrl+C`): badge switches to `○ Offline` and automatically retries with exponential backoff up to ~30 seconds without crashing.
  - Malformed WebSocket frames (e.g., non-JSON) are discarded safely without breaking page state.

### B. Contact Form & SMTP Integration (`/contact` & `/api/contact`)
- [ ] **Local SMTP (`SUPPORT_SMTP_HOST=127.0.0.1`, `SUPPORT_SMTP_PORT=2525`)**:
  - Start the local Python server: `python -m aiosmtpd -n -l 127.0.0.1:2525 -c aiosmtpd.handlers.Mailbox mailbox`.
  - Submit a message on `http://localhost:3000/contact`.
  - Form submits successfully (`sentViaSmtp: true`).
  - The message arrives under `network/mailbox/new/` as a valid RFC 5322 email with clean subject and headers.
- [ ] **Production / Gmail SMTP Settings (Deployed Preview)**:
  - Configure `SUPPORT_SMTP_HOST=smtp.gmail.com`, `SUPPORT_SMTP_PORT=587`, `SUPPORT_SMTP_USER`, and `SUPPORT_SMTP_PASSWORD`.
  - Submit the contact form.
  - NodeMailer connects using STARTTLS (`requireTLS: true`) and delivers the inquiry to `SUPPORT_INBOX`.
- [ ] **No SMTP Variables Configured**:
  - Leave `SUPPORT_SMTP_HOST` unset.
  - Submit the contact form.
  - The message is safely retained in internal storage first; the visitor receives a success response with mailto/Gmail fallback links.
  - Zero internal errors, zero leaked server paths or credentials in console or response.
- [ ] **Spam Protections Verified**:
  - Honeypot: Submitting with `hp_field` populated returns success silently but drops email dispatch.
  - Min fill time: Submitting faster than 2 seconds returns success silently without email dispatch.
  - Rate limit: 4th submission within 24 hours from same IP returns `429 Too Many Requests`.

---

## 10. Customer Dashboard & C# Customer API Verification Checklist (`010_customer_dashboard.sql`)

### A. Database Migration, Demo Seed & RLS Verification
- [ ] **Run Migration 010**:
  - Execute [`db/migrations/010_customer_dashboard.sql`](file:///Users/mrcom/Documents/prolink/db/migrations/010_customer_dashboard.sql) in the Supabase SQL Editor.
- [ ] **Run RLS Test Suite (`Tests 1–36`)**:
  - Execute [`db/tests/rls_tests.sql`](file:///Users/mrcom/Documents/prolink/db/tests/rls_tests.sql) in the Supabase SQL Editor and verify `TEST 33` through `TEST 36` report `PASS`:
    - `TEST 33`: Customer can read their own `jobs`, `offers`, and `job_events`, and cannot read another customer's.
    - `TEST 34`: Customer cannot read a professional's phone in `contact_details` before an offer is accepted, and can after acceptance (`status = 'Assigned'`).
    - `TEST 35`: Customer can mark only their own notifications as read (`read_at`).
    - `TEST 36`: Trigger `trg_protect_notifications_columns` blocks authenticated clients from modifying non-`read_at` columns (`type`, `payload`, `user_id`, `created_at`) on `public.notifications`.
- [ ] **Seed Customer Demo Data (Development Only)**:
  - Ensure [`db/seed/001_categories_areas.sql`](file:///Users/mrcom/Documents/prolink/db/seed/001_categories_areas.sql) and [`db/seed/002_admin_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/002_admin_demo_data.sql) are loaded.
  - Edit `v_customer_email` at the top of [`db/seed/003_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/003_customer_demo_data.sql) to match your test customer account and run it in the SQL Editor.
  - Verify 8 jobs across statuses (`Draft`, `Open` without offers, `Open` with 3 offers, `Assigned`, `In progress`, `Completed` with review, `Completed` without review, `Cancelled`), 9 offers, 18 `job_events`, 4 `conversations`, 1 review, and 5 notifications are created.
  - Run [`db/seed/998_remove_customer_demo_data.sql`](file:///Users/mrcom/Documents/prolink/db/seed/998_remove_customer_demo_data.sql) when finished to remove only those customer demo rows.

### B. Canonical Route & Auth Guard Checks
- [ ] **Logged-out guard**: Visiting `/dashboard` or any `/dashboard/*` subroute while signed out redirects to `/sign-in?next=/dashboard...`.
- [ ] **Suspended account guard**: Visiting `/dashboard` as a suspended user (`profiles.is_suspended = true`) signs the user out and redirects to `/sign-in?error=...`.
- [ ] **Legacy `/user` redirects**: Visiting `/user`, `/user/overview`, `/user/post-job`, `/user/jobs`, `/user/jobs/[id]`, or `/user/profile` redirects to the corresponding `/dashboard` path.
- [ ] **Post-login & CTA links**: Signing in as a customer or clicking **Post a Job** / **My dashboard** across the public pages navigates to `/dashboard` or `/dashboard/jobs/new`.

### C. Customer Dashboard Flows (`/dashboard/*`)
- [ ] **Overview (`/dashboard`)**:
  - Displays personalized greeting, 4 stat cards (*Active jobs*, *Offers waiting*, *In progress*, *Completed*), **Needs your attention** list, and **Recent activity** from `job_events` (or the 3-step empty state when the customer has zero jobs).
- [ ] **Create & Edit Jobs (`/dashboard/jobs/new` & `/dashboard/jobs/[id]/edit`)**:
  - Validates title (`5–120` chars), description (`20–2000` chars), active category, Lahore area, urgency (`normal` | `urgent`), and optional non-negative PKR budget (`budgetMin <= budgetMax`).
  - Displays honest pricing note: *"Prices are agreed directly with the professional; ProLink does not process payments."*
  - **Save as draft** creates a `Draft` job (`POST /jobs` with `publish: false`); **Post job** creates an `Open` job (`publish: true`) with 7-day `expires_at` and notifies up to 5 matching professionals.
  - Drafts can be edited on `/dashboard/jobs/[id]/edit` (`PATCH /jobs/{id}`) and published (`POST /jobs/{id}/publish`); non-drafts redirect to `/dashboard/jobs/[id]`.
- [ ] **My Jobs (`/dashboard/jobs`)**:
  - Filters jobs by status tabs (*All*, *Open*, *Offers received*, *In progress*, *Completed*, *Closed*) and title search (`20` per page).
- [ ] **Job Detail, Offer Sorting & Lifecycle Actions (`/dashboard/jobs/[id]`)**:
  - Sorts offers by *Lowest price*, *Shortest arrival time*, and *Highest rating* using the single comparator (`web/src/lib/customer/offer-sort.ts`).
  - Displays `"New"` when a professional has `rating_count === 0` (never fake stars).
  - **Accept offer** (`POST /jobs/{id}/offers/{offerId}/accept`) confirms via `<dialog>`, marks the offer `accepted`, rejects other pending offers, assigns the professional, creates the `conversations` row, and reveals the professional's phone number from `contact_details` alongside a disabled **Chat (coming soon)** button.
  - **Cancel job** (`POST /jobs/{id}/cancel`) works from `Draft`, `Open`, `Offers received`, and `Assigned`.
  - **Mark as completed** (`POST /jobs/{id}/complete`) transitions `In progress` $\rightarrow$ `Completed`.
  - **Report a problem** (`POST /jobs/{id}/dispute`) requires a reason of at least 10 characters and transitions `Assigned` or `In progress` $\rightarrow$ `Disputed`.
  - **Leave a review** (`POST /jobs/{id}/review`) submits a 1–5 star rating and optional comment once on `Completed` jobs and renders the submitted review afterward.
- [ ] **Notifications (`/dashboard/notifications`)**:
  - Lists notifications with friendly descriptions and job links, marks individual or all notifications as read (`read_at`), and updates the header unread badge in real time.
- [ ] **Messages (`/dashboard/messages`) & Profile (`/dashboard/profile`)**:
  - `/dashboard/messages` explains that real-time chat is coming soon and lists accepted jobs with links to view the assigned professional's contact details.
  - `/dashboard/profile` updates `full_name`, `area_id`, and 11-digit Pakistani mobile `phone` (`03XXXXXXXXX`) in `contact_details`, allows changing password via `supabase.auth.updateUser`, shows the professional application status card, and displays the support email for account deletion requests.

---

## 11. Professional Dashboard & C# Professional API Verification Checklist (`013_professional_dashboard.sql`)

### A. Database Migration, RLS Suite & Demo Seed Verification
- [ ] **Run Migration 013**:
  - Execute [`db/migrations/013_professional_dashboard.sql`](file:///d:/UET%20STUDY/Third%20Semester/prolink/db/migrations/013_professional_dashboard.sql) in the Supabase SQL Editor.
- [ ] **Run RLS Test Suite (`Tests 37–42`)**:
  - Execute [`db/tests/rls_tests.sql`](file:///d:/UET%20STUDY/Third%20Semester/prolink/db/tests/rls_tests.sql) in the Supabase SQL Editor and verify `TEST 37` through `TEST 42` report `PASS`:
    - `TEST 37`: Approved professional can read `Open` and `Offers received` jobs and jobs assigned to them, and cannot read `Draft` jobs or jobs assigned to another professional.
    - `TEST 38`: `pending` or `suspended` professional cannot read `Open` jobs they do not own.
    - `TEST 39`: Professional can read their own offers, cannot read another professional's offers, and `job_offer_counts` returns only active (`pending` + `accepted`) counts without exposing competitor details.
    - `TEST 40`: Professional cannot read a customer's phone in `contact_details` before their offer is accepted, and can after acceptance (`status = 'Assigned'`).
    - `TEST 41`: `update_my_professional_profile` updates bio, years, availability, skills, areas, and phone, cannot change `status` or `verified`, and rejects non-approved users.
    - `TEST 42`: `my_professional_stats` returns accurate offer, job, review, agreed value, and 8-week bucket counts for the caller only.
- [ ] **Seed Professional Demo Data (Development Only)**:
  - Edit `v_pro_email` at the top of [`db/seed/004_professional_demo_data.sql`](file:///d:/UET%20STUDY/Third%20Semester/prolink/db/seed/004_professional_demo_data.sql) to match your test professional account and run it in the SQL Editor.
  - Verify 6 open opportunities, 4 offers (`pending`, `accepted`, `rejected`, `withdrawn`), 3 assigned jobs (`Assigned`, `In progress`, `Completed`), `job_events`, 2 reviews, and 5 notifications are created.
  - Run [`db/seed/997_remove_professional_demo_data.sql`](file:///d:/UET%20STUDY/Third%20Semester/prolink/db/seed/997_remove_professional_demo_data.sql) when finished to remove only those demo rows.

### B. Access Guards, Mode Switch & Canonical Routes (`/pro/*`)
- [ ] **Route Guards**:
  - Visiting `/pro` while logged out redirects to `/sign-in?next=/pro`.
  - Visiting `/pro` as an admin redirects to `/admin`.
  - Visiting `/pro` as a suspended user or suspended professional signs out and redirects to `/sign-in?error=...`.
  - Visiting `/pro` with professional state `none`, `pending`, or `rejected` redirects to `/become-professional`.
- [ ] **`Hire | Work` Mode Switch & Links**:
  - Approved professionals see the `Hire | Work` mode switch in both `/dashboard` and `/pro` (header and sidebar).
  - `BecomeProfessionalCta` in the `approved` state displays `"Switch to professional mode"` and links to `/pro`.
  - Legacy `/pro/overview`, `/pro/feed`, `/pro/feed/[id]`, and `/pro/active` redirect to `/pro`, `/pro/opportunities`, `/pro/opportunities/[id]`, and `/pro/jobs`.

### C. Professional Dashboard Flows (`/pro/*`)
- [ ] **Availability Toggle (`ProShell`)**:
  - Switching between `Available`, `Busy`, and `Offline` updates `professional_profiles.availability` immediately and displays a warning banner when `Busy` or `Offline`.
- [ ] **Overview (`/pro`)**:
  - Shows greeting, 4 stat cards (*New opportunities*, *Pending offers*, *Active jobs*, *Completed jobs*), **Needs your attention**, recent notifications, profile completeness hint, and 3-step empty guide for first-time professionals.
- [ ] **Opportunities Feed (`/pro/opportunities`) & Detail (`/pro/opportunities/[id]`)**:
  - Defaults to the professional's categories and areas with a *"Show all categories & areas"* switch, category filter (own skills first), area filter, urgency filter, budget filter, keyword search, and *"Hide jobs I already quoted"* toggle.
  - Sorts urgent opportunities first, then newest (`web/src/lib/pro/opportunity-sort.ts`).
  - Opportunity detail shows only the customer's first name (never phone or email) and active offer count from `job_offer_counts`.
  - Submitting an offer (`POST /pro/jobs/{id}/offers`) validates price (`1–10,000,000` PKR), inspection fee (`0–100,000` PKR), arrival time (`10–10,080` minutes with live friendly preview), and optional message (`0–500` chars).
  - Pending offers on open jobs can be edited (`PATCH /pro/offers/{id}`) or withdrawn (`POST /pro/offers/{id}/withdraw`) with `<dialog>` confirmation.
- [ ] **My Offers (`/pro/offers`)**:
  - Displays `Pending`, `Accepted`, `Declined`, and `Withdrawn` tabs with inline edit and withdraw dialogs for pending offers on open jobs.
- [ ] **My Jobs (`/pro/jobs`) & Job Detail (`/pro/jobs/[id]`)**:
  - Lists assigned jobs under `Active`, `Completed`, and `Closed` tabs.
  - Job detail reveals the customer's phone number from `contact_details` (`tel:` link) alongside a disabled **Chat (coming soon)** button.
  - **Start work** (`POST /pro/jobs/{id}/start`) transitions `Assigned` $\rightarrow$ `In progress` and sets `work_started_at`.
  - **Mark work as done** (`POST /pro/jobs/{id}/mark-done`) sets `professional_marked_done_at`, notifies the customer (`work_marked_done`), shows *"Waiting for the customer to confirm"* on `/pro/jobs/[id]`, and surfaces a confirmation banner at the top of `/dashboard/jobs/[id]` and first in `/dashboard` **Needs your attention**.
  - **Report a problem** (`POST /pro/jobs/{id}/dispute`) validates reason (`>= 10` chars) and transitions to `Disputed`.
- [ ] **Reviews (`/pro/reviews`), Performance (`/pro/performance`), Notifications (`/pro/notifications`), Messages (`/pro/messages`), & Profile (`/pro/profile`)**:
  - `/pro/reviews` shows real customer reviews and displays `"New"` when `rating_count === 0`.
  - `/pro/performance` displays stats from `my_professional_stats()`, notes *"Quoted value, not tracked payments"*, and renders the 8-week offers bar chart.
  - `/pro/profile` saves bio (`30–1000`), years (`0–60`), availability, categories (`1–5`), areas (`1–12`), and phone (`03XXXXXXXXX`) via `update_my_professional_profile`, shows read-only *"Reviewed by our team"* status and *"How customers see you"* preview card, and provides password change, sign-out, and support contact details.






## 12. Map & Location Feature Verification Checklist

- [ ] **Deferred map & tile requests**: Confirm in the browser Network tab that zero tile requests fire on `/dashboard/jobs/new`, `/dashboard/jobs/[id]`, `/dashboard/jobs/[id]/edit`, `/pro`, `/pro/opportunities`, `/pro/opportunities/[id]`, `/pro/jobs/[id]`, `/pro/profile`, and `/admin/analytics` until the user clicks **Pick on map**, **Show on map**, or the **Map** feed toggle.
- [ ] **Attribution visible**: Confirm OpenStreetMap (or the configured tile provider) attribution remains visible on every rendered map and cannot be removed or hidden.
- [ ] **Pin placement, dragging, clearing, and live preview chip**: Verify placing a pin by clicking the map, dragging the pin, and clicking **Clear pin** all work, and that the live `Area: X` chip updates immediately.
- [ ] **Service area bounds check**: Verify selecting or placing a pin outside the current service area shows a clear refusal message and does not accept the out-of-bounds coordinates.
- [ ] **Device geolocation (HTTPS mobile)**: Verify **Use my current location** does not prompt on page load, uses a 10-second timeout when clicked over HTTPS on a phone, and shows clear, friendly error messages when permission is denied, position is unavailable, or the request times out.
- [ ] **Keyboard-only accessibility & dialog focus**:
  - **Place pin at map centre** places or updates the pin using keyboard navigation only.
  - Area search filters areas locally and flies the map to the chosen area centre.
  - Screen-reader `aria-live` region announces area updates, focus stays managed, and pressing `Escape` closes the `<dialog>` cleanly.
- [ ] **Post-job & draft edit snapping**: Creating a job with a pin snaps `area_id` on the server, returns the resolved area, writes rounded `approx_lat` / `approx_lng` on `jobs` and exact coordinates + `address_note` in `job_locations`; clearing the pin on a draft edit clears both exact and approximate location columns.
- [ ] **Row Level Security (job location privacy)**:
  - A customer can read their own `job_locations` row and `address_note`.
  - A second professional with only a `Pending` offer sees only the approximate 1 km circle on `/pro/opportunities/[id]` and cannot query `job_locations`.
  - After offer acceptance (`Assigned` or later), the assigned professional can view the exact pin, `address_note`, **Open in OpenStreetMap**, and **Open in Google Maps** links (`rel="noopener noreferrer"` in a new tab) on `/pro/jobs/[id]`.
- [ ] **Professional base pin & covered areas**: On `/pro/profile`, moving the base pin or dragging the **travel-time slider** (5 to 90 minutes, step 5) previews reachable areas (showing the 12-area limit notice when truncated), and **Save** replaces `professional_areas` via `PUT /pro/location`. When unset, `/pro` displays `Set your base location` in the completeness hint.
- [ ] **Opportunities feed map & travel hints**: Switching `/pro/opportunities` to **Map** renders markers at approximate coordinates only (capped at the current page, at most 50) with popups linking to details; list cards show `about N min from your base` when travel hints are available.
- [ ] **Admin demand map**: On `/admin/analytics`, **Demand by area** map circles match the 30-day counts in the accessible table below it.
- [ ] **Offline / blocked tiles fallback**: Blocking tile requests or testing offline shows a short message on the map while the area select dropdown and form submissions still work.
- [ ] **Responsive viewports**: Verify map containers, controls (at least 44px touch targets), dialogs, and forms across `375px`, `768px`, and `1280px` widths.

---

## 13. Unified Dashboard Shell, Consistency & Accessibility

- [ ] **Shell parity across portals**: Open `/dashboard`, `/pro`, and `/admin` at `375px`, `768px`, `1024px`, `1280px`, and `1536px`; confirm the sidebar, top bar, page header, spacing, and radii render identically (only nav links and Hire | Work / availability controls vary by role).
- [ ] **Responsive rail, drawer, and mobile bottom bar**: Verify desktop (`>= 1024px`) displays the `256px` sidebar, tablet (`640px–1023px`) displays the `72px` icon rail with tooltips, and phone (`< 640px`) hides the sidebar, renders the menu drawer trigger, and caps the bottom tab bar at 5 items (4 links + `More`).
- [ ] **Keyboard navigation**: Tab cleanly through skip/shell controls, top bar popovers, `<dialog>` modals (focus trap + Escape close + trigger focus restoration), and sortable `DataTable` headers without mouse input.
- [ ] **Page header & zero duplicate actions**: Confirm every page has a single-purpose `PageHeader` with at most one primary button (never duplicated in the sidebar or cards) and no decorative badges, gradient fills, or redundant "View all" / refresh buttons.
- [ ] **List states (empty, loading, error)**: Verify loading skeletons (`dash-skeleton`), empty states, and error recovery states (`Try again`) across customer jobs (`/dashboard/jobs`), professional opportunities (`/pro/opportunities`), and admin users (`/admin/users`).
- [ ] **Popovers, toasts, and Hire | Work switch**: Confirm the top bar bell popover lists up to 5 recent notifications with unread count badge only when `> 0`, toast notifications are keyboard-dismissible, and the `Hire | Work` segmented switch appears only for customers and approved professionals (never admins).
- [ ] **Reduced motion**: With `prefers-reduced-motion: reduce` enabled in browser dev tools, confirm skeleton pulse animations and popover/transition motion are disabled.

---

## 14. In-App Chat Module Verification Checklist

Run these checks with **two real user accounts** (customer and approved professional) in **two separate browsers** (or normal + incognito) on an accepted job (`Assigned` / `In progress`), plus a **third account** for authorization checks.

- [ ] **Real-time delivery & logical ordering**: Send messages from both customer and professional; confirm they appear on both screens within ~1 second, sorted strictly by `seq`.
- [ ] **Google Chat layout, grouping, date separators & system rows**: Confirm both participants' messages are left-aligned, 32px initials avatar + name + time appear only on the first message of a 5-minute group, date separators (`Today`, `Yesterday`, date) format in `Asia/Karachi`, and `job_events` transitions (`Offer accepted`, `Work started`, etc.) render as centered system rows.
- [ ] **Typing indicator & Presence (`Active now`)**: While typing in one browser, confirm `{Name} is typing...` appears in the other and clears within 4 seconds or on send/blur; confirm the green `Active now` dot appears in the header only while the other person has the conversation open and tab visible.
- [ ] **Read receipts (`Seen`)**: Send a message while the other user has the conversation closed; confirm status says `Sent` (not `Seen`). When the other user opens and focuses the thread with the message in view, confirm `Seen` appears under the sender's last message.
- [ ] **Unread counts, sidebar badge & browser tab title**: Confirm unread message counts update live in the conversation list, on the `Messages` sidebar/drawer/bottom-tab badge (`> 0` only), and in the browser tab prefix `(N) ProLink`, and clear immediately upon reading.
- [ ] **Reply, reactions, edit (inside/outside 15 min) & delete**: Test replying to a message and clicking the reply quote to jump/highlight; toggle emoji reactions (`👍`, `❤️`, `😂`, `😮`, `🙏`, `✅`) and verify counts + `aria-pressed`; edit a message within 15 minutes (shows `(edited)`) and verify editing is disallowed after 15 minutes (`edit_window_over`); soft-delete a message (replaces text/attachments/reactions with `Message deleted`).
- [ ] **Disputed jobs lock edits & deletes**: Move the job to `Disputed`; confirm the warning banner appears (`"This job is under review. Messages cannot be edited or deleted."`) and edit/delete actions are blocked in both UI and RPC.
- [ ] **Offline queue & catch-up without duplicates**: Switch one browser to Offline in DevTools, send 2 messages (verify in-memory `Sending` queue and `beforeunload` prompt if leaving, and verify zero message text in `localStorage`/`sessionStorage`), then switch back to Online; confirm both messages deliver without duplicates. Close and reopen the tab while offline messages arrive and confirm missed messages are caught up automatically.
- [ ] **Mid-send drop & manual Retry / Discard**: Throttle/block network mid-send until retries fail; confirm `Failed` status appears with `Retry` and `Discard`. Click `Retry` after restoring connectivity and verify no duplicate rows are created (`client_id` idempotency).
- [ ] **Rate limiting**: Send >20 messages within 60 seconds; confirm the friendly rate-limit error appears (`"You are sending messages too fast. Wait a moment and try again."`).
- [ ] **Image attachments & EXIF stripping**: Attach/paste/drop a large JPEG/PNG/WebP image; confirm the compression summary (`"X MB to Y KB"`) and EXIF-stripped hint appear, the signed image renders cleanly in the grid and opens in the native `<dialog>` lightbox (prev/next, Escape, download), and a third non-participant account cannot load the signed URL or upload to the bucket.
- [ ] **Private channel & route authorization**: Using a third account, open `/dashboard/messages/<conv_id>` or `/pro/messages/<conv_id>` (expect 404) and attempt to subscribe to `chat:<conv_id>` (expect `CHANNEL_ERROR`).
- [ ] **Closed conversations (`Cancelled` / `Expired`)**: Open a conversation for a `Cancelled` or `Expired` job; confirm the closed banner is shown and the composer is disabled.
- [ ] **Reporting**: Report a conversation and a specific message (`Spam`, `Harassment`, etc.); confirm a row is inserted into `public.reports` (with `Message ID: ...` in `details` when reporting a single message) and a confirmation toast appears.
- [ ] **Call button visibility**: Confirm the `tel:` Call button appears in the header and details panel only when `contact_details.phone` is readable under `can_see_contact()`.
- [ ] **Keyboard-only accessibility & screen reader**: Navigate conversation list, search, filter chips, message rows, hover/focus toolbar, emoji picker, composer (`Enter`, `Shift+Enter`, `Escape`, `ArrowUp`), and lightbox using keyboard only; verify `aria-live="polite"` announces incoming messages without reading loaded history.
- [ ] **Reduced motion & responsive viewports**: With `prefers-reduced-motion: reduce`, verify transitions and reconnect pulse stop. Check layouts at `375px` (with on-screen keyboard keeping composer visible), `768px`, `1024px`, and `1280px`.
- [ ] **Network diagnostics panel**: With `NEXT_PUBLIC_CHAT_DIAGNOSTICS` unset, confirm **Network** does not appear in the thread menu. With `NEXT_PUBLIC_CHAT_DIAGNOSTICS=1` locally, open **Network**, test **Polling comparison (3s)** and **Export CSV** (confirm CSV contains timings and byte sizes only, no message text).


---

## 15. Lahore Blue Theme Visual & Accessibility Verification Checklist

Review every route and interactive state below across **`375px`**, **`768px`**, **`1024px`**, and **`1280px`** viewports (light mode only):

### A. Public Site & Auth Pages
- [ ] **Landing page (`/`)**: Vertical hero wash (`#F3F6FF` to `#FFFFFF`), single `--brand-soft` offset shape behind the hero photo, white popular chips with hairline border and cobalt text, ONE saffron (`#F5A524`) highlighter underline on a single key headline word, 5 cycling category tile tints (`cobalt`, `saffron`, `coral`, `sky`, `sage`), soft `--brand-soft` step pills in "How it works", alternating white/cream/blush sections (~60% white overall), cobalt gradient CTA bands (`--brand-deep` -> `--brand` with white text), and navy footer (`#0E1B3D`) with crisp white wordmark.
- [ ] **Urdu RTL mode (`/` with Urdu toggle on)**: Confirm `dir="rtl"` mirrors directional arrows, the hero offset shape, and the saffron headline underline cleanly with zero horizontal overflow or clipping.
- [ ] **Public subpages (`/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy`)**: Confirm flat `--surface-tint` heroes, flat `--brand-deep` CTA banners (no subpage gradients), cobalt active tabs/buttons, no image hover scale effects, and readable copy.
- [ ] **Auth pages & wizard (`/sign-in`, `/sign-up`, `/forgot-password`, `/become-professional`, `/become-professional/sign-in`, `/become-professional/submitted`)**: Confirm forms unchanged, cobalt side panel gradient + emblem glow, cobalt links/focus rings/checkboxes/radios, and Google OAuth button trademark colors intact.

### B. Logged-In Portals & Shared Modules
- [ ] **Customer portal (`/dashboard`, `/dashboard/jobs`, `/dashboard/jobs/new`, `/dashboard/jobs/[id]`, `/dashboard/professionals`, `/dashboard/favorites`, `/dashboard/profile`)**: Calm white cards on `#F6F8FC`, cobalt primary buttons and active nav, no dashboard gradients.
- [ ] **Professional portal (`/pro`, `/pro/feed`, `/pro/opportunities`, `/pro/offers`, `/pro/jobs`, `/pro/performance`, `/pro/level`, `/pro/profile`)**: Same unified `AppShell`, cobalt primary controls, calm KPI cards, and celebration confetti/XP popups using only brand/brand-highlight/accent/secondary palette tokens.
- [ ] **Admin portal (`/admin`, `/admin/users`, `/admin/applications`, `/admin/jobs`, `/admin/disputes`, `/admin/reports`, `/admin/analytics`, `/admin/insights`, `/admin/audit`)**: Same unified `AppShell`, crisp hairline tables, and cobalt/saffron/slate charts (at most 3 series).
- [ ] **In-app chat (`/dashboard/messages`, `/pro/messages`)**: Conversation list, active thread, composer, reaction chips, typing indicator, presence dot, and unread badges (danger red `#B3261E` for unread/error — never coral).
- [ ] **Notifications, dialogs, snackbars, popovers & menus**: Verify bell badge (danger red when `> 0`), modal `<dialog>` backdrops, toast snackbars, and action menus use Lahore Blue tokens cleanly.
- [ ] **Charts & maps**: Verify BarChart, HorizontalBarChart, Recharts analytics (`--chart-1`/`--chart-2`/`--chart-3`), and Leaflet maps (cobalt pins/coverage circles + soft fill, saffron approximate circle, transparent cobalt demand circles, styled surface/border controls, OpenStreetMap attribution visible and unchanged).
- [ ] **Error, 404 & status pages (`/status`, invalid route 404, error boundaries)**: Confirm cobalt/danger tokens with zero leftover green.

### C. Brand Assets, Accessibility & Performance
- [ ] **Browser tab favicon & app icons**: Hard-refresh (`Cmd+Shift+R` / `Ctrl+Shift+R`) and verify the cobalt circular `P` favicon renders cleanly in the browser tab and bookmarks with no green fringe.
- [ ] **Zero leftover green**: Visually confirm no old forest green (`#0F6B3E`) remains anywhere across public pages, portals, logos, or icons (note: green status chips for `Completed`/`Approved`/`Resolved` are semantic status only).
- [ ] **Color-independent status chips**: Confirm every status chip remains distinguishable without color via explicit text labels alongside its status dot.
- [ ] **Keyboard focus rings**: Tab through every control on light and dark/footer/gradient surfaces and verify a crisp `2px` focus ring (`--brand` on light, `--brand-highlight` on dark) with `2px` offset.
- [ ] **Automated contrast & Lighthouse**: Run `node web/scripts/check-contrast.mjs` (`63/63 PASS`) and run Lighthouse on `/` (mobile preset) confirming **Accessibility >= 90** and **Performance >= 90**.


---

## 16. Public Brand Preloader & Text Reveal Verification Checklist

Use a **fresh Private / Incognito window** for first-load checks, and append **`?intro=1`** in development (`npm run dev`) to force the preloader on demand regardless of `sessionStorage` or reload state.

### A. Brand Preloader (`/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy`)
- [ ] **First hard load (Private window)**: Open `/` in a new Private window; confirm the full-viewport Lahore Blue gradient panel with centered white logo and 3px saffron progress bar appears before first paint and lifts out smoothly within ~1.3s.
- [ ] **Reload & same-session suppression**: Reload `/` (`F5` / `Cmd+R`) and confirm the preloader does **not** appear. Open `/services` or `/about` in the same session and confirm it does **not** appear.
- [ ] **Client-side navigation**: Click navbar links across `/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy` and confirm the preloader never re-triggers.
- [ ] **Dev `?intro=1` helper**: In `npm run dev`, visit `/?intro=1` and `/about?intro=1` to test the timeline repeatedly; confirm `intro=1` is absent from production builds (`npm run build`).
- [ ] **Excluded routes (first load in Private window)**: Open `/sign-in`, `/sign-up`, `/forgot-password`, `/become-professional`, `/dashboard`, `/pro`, `/admin`, and an invalid 404 URL as the first load in a fresh Private window; confirm the preloader never appears.
- [ ] **Reduced motion, Save-Data & JS disabled**: Enable `prefers-reduced-motion: reduce`, or `Save-Data`, or disable JavaScript in DevTools; confirm the preloader never appears and all page text is immediately visible.
- [ ] **CSS failsafe (2.2s)**: Block client JS after the `<head>` script runs and confirm the overlay automatically hides (`visibility: hidden; pointer-events: none`) by 2.2s.
- [ ] **Layout stability & focus**: Confirm the page underneath does not scroll, resize, or shift (`CLS = 0`), and `Tab` focus is never trapped by the `aria-hidden="true"` overlay.

### B. Text & Block Reveals + Urdu RTL
- [ ] **Landing hero & below-the-fold**: Confirm hero H1 reveals word-by-word right after the preloader exits (or immediately when skipped), the saffron underline draws from reading-direction start, lead copy/chips/buttons stagger cleanly, and below-the-fold sections animate once on scroll.
- [ ] **Public subpages & Auth headings**: Confirm headings and cards reveal cleanly on `/about`, `/services`, `/features`, `/faqs` (accordion open/close unaffected), `/contact` (form fields do not animate), `/privacy-policy` (only H1 and first paragraph animate; legal text stays static), and `/sign-in` / `/sign-up` / `/forgot-password` (headings only; forms do not animate).
- [ ] **Urdu RTL & language switch**: Switch to Urdu (`اردو`) and confirm zero clipped glyphs, right-to-left stagger and underline direction, and no re-animation when toggling English/Urdu (`data-reveal="skip"`).
- [ ] **Screen reader**: Verify VoiceOver/NVDA reads each word-revealed heading as a single uninterrupted sentence (via `aria-label` on the heading and `aria-hidden="true"` on animated word spans).

---

## 17. Performance & Mobile Slow-4G Verification Checklist

Use a real phone over mobile data (4G/LTE in Pakistan) after deploying all changes (`web/`, migration `038`, C# `api/`, and Python `insight/`):

### A. Cold Mobile Load & Caching Verification
- [ ] **Run production smoke script:** Run `node scripts/perf-smoke.mjs https://<your-vercel-domain>` from your terminal and confirm all public routes (`/`, `/services`, `/features`, `/about`, `/faqs`, `/contact`, `/privacy-policy`, `/sign-in`, `/sign-up`) return `200`, `Cache-Control: s-maxage=31536000` (or framework static cache), and `x-vercel-cache: HIT` on the second request.
- [ ] **Cold load on phone mobile data:** Open a fresh Private tab over cellular data on `/` (landing hero + search), `/sign-in` (small WebP logo, no 1.4 MB PNG download), `/dashboard` (Customer Overview), `/pro` (Pro Overview), and `/dashboard/messages` (Chat); confirm shells/skeletons appear immediately during route transitions and no blank screens appear.
- [ ] **Static header auth state without flash:** While signed in, hard-refresh `/` and confirm the top navbar resolves your signed-in avatar/portal pill cleanly via the client session island without shifting layout (`CLS = 0`).

### B. Selective Font & Script Loading
- [ ] **English default skips Urdu font:** Open Chrome DevTools -> Network -> Font filter on `/` in English mode and confirm **only 1 Latin font (`Plus Jakarta Sans`)** downloads (`IBM Plex Sans Arabic` is **not** requested).
- [ ] **Urdu mode loads Arabic font on demand:** Toggle the language switch to Urdu (`اردو`) and confirm `IBM Plex Sans Arabic` downloads only at that point with zero broken glyphs or RTL overflow.

### C. Protected Redirects, Realtime & Cold-Start Waking UX
- [ ] **Logged-out redirects & privacy headers:** In a logged-out browser, verify `/dashboard`, `/dashboard/jobs`, `/dashboard/messages`, `/pro`, `/pro/opportunities`, `/pro/messages`, `/admin`, `/admin/applications`, and `/become-professional` all redirect immediately (`307`) to sign-in and carry `Cache-Control: private, no-store`.
- [ ] **Realtime delivery & optimistic UI:** Send a chat message from a second session, mark notifications read, and toggle pro availability (`/pro/profile`); verify live badge/message delivery without opening duplicate `inbox:` WebSocket channels and instant UI updates with clean error rollback on offline failure.
- [ ] **Sleeping backend resilience:** Trigger a job creation or offer mutation while the Render C# service is asleep (`> 3s` cold start); verify the non-blocking inline `"The server is waking up. This can take up to a minute."` banner appears after 3 seconds, retries once automatically, and completes or falls back cleanly without blocking the rest of the page.

---

## 18. Insights (Model Card, Anomaly Signals & Area Segments) Verification Checklist

Verify all checks below as an **admin** account and as a **non-admin** account across **`375px`**, **`768px`**, and **`1280px`** viewports:

### A. Navigation, Provenance Banner & Service Resilience
- [ ] **Navigation entry**: On desktop (`1280px`), click **Insights** in the admin sidebar and confirm `/admin/insights` redirects to `/admin/insights/model` with three primary M3 tabs (**Model**, **Anomalies**, **Segments**). On mobile (`375px`), tap **More** in the bottom bar to open the drawer and open **Insights**.
- [ ] **Synthetic data provenance banner**: Whenever any tab displays `synthetic` or `demo` provenance, confirm the prominent banner appears at the top reading: `"Based on synthetic demo data. Do not treat these numbers as real-world results."`
- [ ] **Python wake-up & unavailable state**: With the Render Python `insight/` service asleep (`> 3s` cold start), open `/admin/insights/model` or trigger a scan/recompute and confirm the friendly waking-up banner appears; stop/misconfigure Python (`INSIGHT_URL` unreachable or invalid key) and confirm C# returns `503` (`insight_unavailable`) with `"The analysis service is not available right now."` and writes zero rows to `anomaly_flags`, `insight_snapshots`, or `admin_actions`.

### B. Model Tab (`/admin/insights/model`)
- [ ] **Model card metrics**: Verify header metadata (`Multinomial Naive Bayes`, version, UTC `trained_at`, source badge), stat cards (`Macro F1`, `Macro Precision`, `Macro Recall`, `Accuracy`, `5-Fold CV Mean ± Std`), baseline comparison table (`majority_class`, `keyword_rules`, ML candidates), per-class F1 bar chart & table, accessible confusion matrix table (counts, row percentages, hover titles, diagonal emphasis), top-10 feature chips with weight bars, Limitations list, and collapsible metric glossary. Confirm no retraining button is shown.

### C. Anomalies Tab (`/admin/insights/anomalies`) & Overview Queue
- [ ] **Word-choice & non-punitive framing**: Confirm copy strictly says `"unusual activity"` and `"signals for review"` (never `fraud`, `fraudster`, `scam`, or `AI`), alongside the card `"Signals are hints for review, not accusations. Nothing happens automatically."`
- [ ] **Run scan & view flags**: Select a lookback window (`1`–`30` days), click **Run scan**, confirm the snackbar displays inserted/updated/kept counts, and inspect rows (linked to `/admin/jobs/[id]`), rule labels, score bars, plain-sentence reasons, and numeric evidence.
- [ ] **Dismiss & Confirm dialogs**: Click **Dismiss** or **Confirm** from the row menu; verify submitting an empty or `< 5` character note is rejected with validation feedback, and submitting `>= 5` characters succeeds, updates status, and inserts an `admin_actions` audit entry (`dismissed` flags remain dismissed on subsequent scans unless score rises by `> 0.20`).
- [ ] **Overview "Needs attention" queue**: Navigate to `/admin` and verify open anomaly flags appear in the unified **Needs attention** review queue alongside reports/disputes/applications.

### D. Segments Tab (`/admin/insights/segments`)
- [ ] **Recompute & RLS snapshot load**: Click **Recompute segments**; confirm `insight_snapshots` (`kind = 'area_segments'`) updates and renders cluster summary cards (suggested focus, area count, demand, completion rate, supply ratio), the lazy-loaded Leaflet map with segment-colored area circles + text legend + neutral outlines for `"Insufficient data"` areas, sortable area table, and methods card (`k`, silhouette score, stability ARI, window, computed timestamp). Reload while Python is stopped and confirm the stored snapshot still renders.

### E. Access Control & Responsive Layouts (`375px`, `768px`, `1280px`)
- [ ] **Non-admin denial**: Signed in as a customer or professional (non-admin), visit `/admin/insights/model`, `/admin/insights/anomalies`, `/admin/insights/segments`, call `POST /admin/anomalies/scan` and `POST /admin/segments/recompute`, and query `anomaly_flags`, `insight_snapshots`, or `admin_review_anomaly_flag`; confirm every route/endpoint/RPC denies access (`401`/`403`/redirect/RLS error).
- [ ] **Responsive layout check**: Inspect all three Insights tabs at `375px`, `768px`, and `1280px` ensuring zero horizontal page overflow, readable confusion matrix scrolling on small screens, accessible mobile drawer navigation, and unobstructed dialogs.


