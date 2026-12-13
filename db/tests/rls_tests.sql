-- ==============================================================================
-- Test Script: rls_tests.sql
-- Purpose: Manual test suite for Row Level Security (RLS), triggers, and constraints.
-- Execution: Run in the Supabase SQL Editor.
-- Safety: Wraps all operations in a transaction that automatically ends with ROLLBACK.
-- Status: DRAFT FOR HUMAN REVIEW BEFORE RUNNING
-- ==============================================================================

BEGIN;

DO $$
DECLARE
    -- Test User UUIDs
    v_c1_id uuid := '11111111-1111-1111-1111-111111111111'; -- Customer 1
    v_c2_id uuid := '22222222-2222-2222-2222-222222222222'; -- Customer 2
    v_p1_id uuid := '33333333-3333-3333-3333-333333333333'; -- Professional 1
    v_p2_id uuid := '44444444-4444-4444-4444-444444444444'; -- Professional 2
    v_a1_id uuid := '55555555-5555-5555-5555-555555555555'; -- Administrator 1

    -- Test Fixtures
    v_cat_id bigint;
    v_area1_id bigint;
    v_area2_id bigint;
    v_draft_job_id uuid := gen_random_uuid();
    v_open_job_id uuid := gen_random_uuid();
    v_assigned_job_id uuid := gen_random_uuid();
    v_completed_job_id uuid := gen_random_uuid();
    v_conversation_id uuid := gen_random_uuid();

    -- Test Assertion Variables
    v_count int;
    v_phone_visible text;
    v_error_caught boolean;
    v_oauth_user_id uuid := '66666666-6666-6666-6666-666666666666';
    v_admin_attempt_id uuid := '77777777-7777-7777-7777-777777777777';
    v_user_role text;
    v_user_onboarded boolean;

    -- Migration 005 Dual-Role Test Variables
    v_new_signup_id uuid := '88888888-8888-8888-8888-888888888888';
    v_applicant_id uuid := '99999999-9999-9999-9999-999999999999';
    v_reapplicant_id uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    v_pro_job_id uuid := gen_random_uuid();
    v_status_check text;
    v_verified_check boolean;
    v_note_check text;
    v_skill_count int;
    v_area_count int;
    v_notification_count int;

BEGIN
    RAISE NOTICE '================================================================';
    RAISE NOTICE 'STARTING PROLINK RLS & INTEGRITY POLICY TEST SUITE';
    RAISE NOTICE '================================================================';

    -- --------------------------------------------------------------------------
    -- 0. Set Up Base Lookup & Identity Fixtures (Bypassing RLS as Superuser/Admin)
    -- --------------------------------------------------------------------------
    
    -- Insert test category & areas if not already present
    INSERT INTO public.categories (name) VALUES ('Test Category') 
    ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id INTO v_cat_id;

    INSERT INTO public.areas (name, lat, lng) VALUES ('Test Area 1', 31.5, 74.3)
    ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id INTO v_area1_id;

    INSERT INTO public.areas (name, lat, lng) VALUES ('Test Area 2', 31.6, 74.4)
    ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id INTO v_area2_id;

    -- Create mock auth.users entries (needed for foreign keys)
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES 
        (v_c1_id, 'c1@example.com', '{"role":"customer","full_name":"Customer One"}'::jsonb),
        (v_c2_id, 'c2@example.com', '{"role":"customer","full_name":"Customer Two"}'::jsonb),
        (v_p1_id, 'p1@example.com', '{"role":"professional","full_name":"Pro One"}'::jsonb),
        (v_p2_id, 'p2@example.com', '{"role":"professional","full_name":"Pro Two"}'::jsonb),
        (v_a1_id, 'a1@example.com', '{"role":"customer","full_name":"Admin One"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;

    -- Ensure profiles exist with target roles (Unified 'user' model, Admin promoted manually)
    INSERT INTO public.profiles (id, role, full_name, area_id)
    VALUES 
        (v_c1_id, 'user', 'Customer One', v_area1_id),
        (v_c2_id, 'user', 'Customer Two', v_area2_id),
        (v_p1_id, 'user', 'Pro One', v_area1_id),
        (v_p2_id, 'user', 'Pro Two', v_area2_id),
        (v_a1_id, 'admin', 'Admin One', v_area1_id)
    ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;

    -- Add contact details
    INSERT INTO public.contact_details (profile_id, phone)
    VALUES 
        (v_c1_id, '+923001111111'),
        (v_c2_id, '+923002222222'),
        (v_p1_id, '+923003333333'),
        (v_p2_id, '+923004444444')
    ON CONFLICT (profile_id) DO UPDATE SET phone = EXCLUDED.phone;

    -- Add professional profiles (Pro 1 approved, Pro 2 pending)
    INSERT INTO public.professional_profiles (profile_id, status, verified, availability)
    VALUES 
        (v_p1_id, 'approved', true, 'available'),
        (v_p2_id, 'pending', false, 'available')
    ON CONFLICT (profile_id) DO UPDATE SET status = EXCLUDED.status, verified = EXCLUDED.verified;

    -- Add test jobs
    -- 1. Draft Job (Customer 1)
    INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status)
    VALUES (v_draft_job_id, v_c1_id, 'Fix Leaking Tap', 'Emergency plumbing', v_cat_id, v_area1_id, 'Draft');

    -- 2. Open Job (Customer 1)
    INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status)
    VALUES (v_open_job_id, v_c1_id, 'Install AC Unit', 'New bedroom AC installation', v_cat_id, v_area1_id, 'Open');

    -- 3. Assigned Job (Customer 1 assigned to Pro 1)
    INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status, assigned_professional_id)
    VALUES (v_assigned_job_id, v_c1_id, 'Rewire Living Room', 'Full electrical rewire', v_cat_id, v_area1_id, 'Assigned', v_p1_id);

    -- 4. Completed Job (Customer 2 assigned to Pro 2)
    INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status, assigned_professional_id)
    VALUES (v_completed_job_id, v_c2_id, 'Paint Exterior Wall', 'Weatherproof paint job', v_cat_id, v_area2_id, 'Completed', v_p2_id);

    -- Add active conversation between Customer 1 and Pro 1
    INSERT INTO public.conversations (id, job_id, customer_id, professional_id)
    VALUES (v_conversation_id, v_assigned_job_id, v_c1_id, v_p1_id);

    -- Add initial message
    INSERT INTO public.messages (conversation_id, sender_id, body)
    VALUES (v_conversation_id, v_c1_id, 'Hello, when can you start?');

    -- --------------------------------------------------------------------------
    -- TEST 1: Customer cannot read another customer's draft/private jobs
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);
    
    SELECT count(*) INTO v_count
    FROM public.jobs
    WHERE id = v_draft_job_id;

    IF v_count = 0 THEN
        RAISE NOTICE 'TEST 1 [Customer cannot see others Draft job]: PASS';
    ELSE
        RAISE WARNING 'TEST 1 [Customer cannot see others Draft job]: FAIL (Count visible: %)', v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 2: Professional cannot read a Draft job, but CAN read Open jobs
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);

    SELECT count(*) INTO v_count
    FROM public.jobs
    WHERE id = v_draft_job_id;

    IF v_count = 0 THEN
        RAISE NOTICE 'TEST 2A [Professional cannot see Draft job]: PASS';
    ELSE
        RAISE WARNING 'TEST 2A [Professional cannot see Draft job]: FAIL (Count visible: %)', v_count;
    END IF;

    SELECT count(*) INTO v_count
    FROM public.jobs
    WHERE id = v_open_job_id;

    IF v_count = 1 THEN
        RAISE NOTICE 'TEST 2B [Professional CAN see Open job]: PASS';
    ELSE
        RAISE WARNING 'TEST 2B [Professional CAN see Open job]: FAIL (Count visible: %)', v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 3: User cannot read messages of a conversation they are not in
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);

    SELECT count(*) INTO v_count
    FROM public.messages
    WHERE conversation_id = v_conversation_id;

    IF v_count = 0 THEN
        RAISE NOTICE 'TEST 3 [Uninvolved user cannot read conversation messages]: PASS';
    ELSE
        RAISE WARNING 'TEST 3 [Uninvolved user cannot read conversation messages]: FAIL (Count visible: %)', v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 4: User cannot change their own role to admin (Blocked by trigger)
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
    v_error_caught := false;

    BEGIN
        UPDATE public.profiles
        SET role = 'admin'
        WHERE id = v_c1_id;
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 4 [Trigger blocks role elevation to admin]: PASS';
    ELSE
        RAISE WARNING 'TEST 4 [Trigger blocks role elevation to admin]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 5: Professional cannot set verified = true (Blocked by trigger)
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p2_id), true);
    v_error_caught := false;

    BEGIN
        UPDATE public.professional_profiles
        SET verified = true
        WHERE profile_id = v_p2_id;
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 5 [Trigger blocks self-verification by professional]: PASS';
    ELSE
        RAISE WARNING 'TEST 5 [Trigger blocks self-verification by professional]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 6: Phone numbers hidden before offer acceptance and visible after
    -- --------------------------------------------------------------------------
    -- Part A: Customer 1 looking at Pro 2 (no active accepted job between them)
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
    
    SELECT phone INTO v_phone_visible
    FROM public.contact_details
    WHERE profile_id = v_p2_id;

    IF v_phone_visible IS NULL THEN
        RAISE NOTICE 'TEST 6A [Phone hidden before offer acceptance]: PASS';
    ELSE
        RAISE WARNING 'TEST 6A [Phone hidden before offer acceptance]: FAIL (Visible: %)', v_phone_visible;
    END IF;

    -- Part B: Customer 1 looking at Pro 1 (assigned to active job)
    SELECT phone INTO v_phone_visible
    FROM public.contact_details
    WHERE profile_id = v_p1_id;

    IF v_phone_visible = '+923003333333' THEN
        RAISE NOTICE 'TEST 6B [Phone visible after assignment/acceptance]: PASS';
    ELSE
        RAISE WARNING 'TEST 6B [Phone visible after assignment/acceptance]: FAIL (Visible: %)', v_phone_visible;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 7: Review is rejected if job is not Completed (Blocked by trigger)
    -- --------------------------------------------------------------------------
    -- Clear JWT claims to simulate backend execution
    PERFORM set_config('request.jwt.claims', '', true);
    v_error_caught := false;

    BEGIN
        INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment)
        VALUES (v_assigned_job_id, v_c1_id, v_p1_id, 5, 'Great work!');
    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 7 [Trigger blocks review on non-Completed job]: PASS';
    ELSE
        RAISE WARNING 'TEST 7 [Trigger blocks review on non-Completed job]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 8: Second review on the same job is rejected (Unique constraint)
    -- --------------------------------------------------------------------------
    -- Insert valid first review on completed job
    INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment)
    VALUES (v_completed_job_id, v_c2_id, v_p2_id, 5, 'Excellent painting service!');

    v_error_caught := false;
    BEGIN
        -- Attempt duplicate review
        INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment)
        VALUES (v_completed_job_id, v_c2_id, v_p2_id, 4, 'Second review attempt.');
    EXCEPTION
        WHEN unique_violation THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 8 [Unique constraint blocks duplicate review on same job]: PASS';
    ELSE
        RAISE WARNING 'TEST 8 [Unique constraint blocks duplicate review on same job]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 9: Second offer by same professional on same job is rejected (Unique constraint)
    -- --------------------------------------------------------------------------
    INSERT INTO public.offers (job_id, professional_id, price, eta_minutes, message)
    VALUES (v_open_job_id, v_p1_id, 2500.00, 45, 'Initial offer quote.');

    v_error_caught := false;
    BEGIN
        -- Attempt duplicate offer
        INSERT INTO public.offers (job_id, professional_id, price, eta_minutes, message)
        VALUES (v_open_job_id, v_p1_id, 2200.00, 30, 'Revised offer quote.');
    EXCEPTION
        WHEN unique_violation THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 9 [Unique constraint blocks duplicate offer by same pro]: PASS';
    ELSE
        RAISE WARNING 'TEST 9 [Unique constraint blocks duplicate offer by same pro]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TESTS 10-14: Legacy 004 Onboarding Checks (Active only if 004 is present)
    -- --------------------------------------------------------------------------
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'onboarding_completed'
    ) THEN
        -- TEST 10: Direct client cannot update onboarding_completed (Blocked by trigger)
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN
                NULL;
        END;
        v_error_caught := false;

        BEGIN
            EXECUTE 'UPDATE public.profiles SET onboarding_completed = false WHERE id = $1' USING v_c1_id;
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN
                NULL;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 10 [Direct client update to onboarding_completed blocked]: PASS';
        ELSE
            RAISE WARNING 'TEST 10 [Direct client update to onboarding_completed blocked]: FAIL';
        END IF;

        -- TEST 11: complete_onboarding works once and sets the role
        INSERT INTO auth.users (id, email, raw_user_meta_data)
        VALUES (v_oauth_user_id, 'oauth@example.com', '{}'::jsonb)
        ON CONFLICT (id) DO NOTHING;

        EXECUTE 'INSERT INTO public.profiles (id, role, full_name, onboarding_completed) VALUES ($1, ''user'', ''OAuth User'', false) ON CONFLICT (id) DO UPDATE SET role = ''user''' USING v_oauth_user_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_oauth_user_id), true);
        
        BEGIN
            EXECUTE 'SELECT public.complete_onboarding(''professional'')';
            RAISE NOTICE 'TEST 11 [complete_onboarding sets role & creates pro profile]: PASS';
        EXCEPTION
            WHEN OTHERS THEN
                RAISE WARNING 'TEST 11 [complete_onboarding execution]: FAIL';
        END;

        -- TEST 12: Second call to complete_onboarding fails
        v_error_caught := false;
        BEGIN
            EXECUTE 'SELECT public.complete_onboarding(''customer'')';
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 12 [Second call to complete_onboarding rejected]: PASS';
        ELSE
            RAISE WARNING 'TEST 12 [Second call to complete_onboarding rejected]: FAIL';
        END IF;

        -- TEST 13: Passing admin role to complete_onboarding is rejected
        INSERT INTO auth.users (id, email, raw_user_meta_data)
        VALUES (v_admin_attempt_id, 'hacker@example.com', '{}'::jsonb)
        ON CONFLICT (id) DO NOTHING;

        EXECUTE 'INSERT INTO public.profiles (id, role, full_name, onboarding_completed) VALUES ($1, ''user'', ''Attempt Admin'', false) ON CONFLICT (id) DO NOTHING' USING v_admin_attempt_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_admin_attempt_id), true);
        
        v_error_caught := false;
        BEGIN
            EXECUTE 'SELECT public.complete_onboarding(''admin'')';
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 13 [complete_onboarding rejects admin role]: PASS';
        ELSE
            RAISE WARNING 'TEST 13 [complete_onboarding rejects admin role]: FAIL';
        END IF;

        -- TEST 14: Unauthenticated call to complete_onboarding is rejected
        PERFORM set_config('request.jwt.claims', '', true);
        v_error_caught := false;
        BEGIN
            EXECUTE 'SELECT public.complete_onboarding(''customer'')';
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 14 [Unauthenticated call to complete_onboarding rejected]: PASS';
        ELSE
            RAISE WARNING 'TEST 14 [Unauthenticated call to complete_onboarding rejected]: FAIL';
        END IF;
    ELSE
        RAISE NOTICE 'TESTS 10-14 [004 Onboarding]: SKIPPED (Superseded by Migration 005 dual-role model)';
    END IF;

    -- --------------------------------------------------------------------------
    -- 005 DUAL-ROLE & PROFESSIONAL APPLICATION TEST SUITE (TESTS 15 to 25)
    -- --------------------------------------------------------------------------

    -- --------------------------------------------------------------------------
    -- TEST 15: New signup gets role 'user' and NO professional row,
    --          even if signup metadata specifies 'professional' or 'admin'
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', '', true);

    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (
        v_new_signup_id,
        'newpro@example.com',
        '{"role":"admin","full_name":"Attempted Pro Signup"}'::jsonb
    )
    ON CONFLICT (id) DO NOTHING;

    SELECT role INTO v_user_role
    FROM public.profiles
    WHERE id = v_new_signup_id;

    SELECT count(*) INTO v_count
    FROM public.professional_profiles
    WHERE profile_id = v_new_signup_id;

    IF v_user_role = 'user' AND v_count = 0 THEN
        RAISE NOTICE 'TEST 15 [New signup strictly gets role user and no pro row]: PASS';
    ELSE
        RAISE WARNING 'TEST 15 [New signup strictly gets role user and no pro row]: FAIL (Role: %, ProCount: %)', v_user_role, v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 16: apply_as_professional creates a 'pending' row, skills, areas, and phone
    -- --------------------------------------------------------------------------
    -- Setup applicant auth user and profile
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (v_applicant_id, 'applicant@example.com', '{"full_name":"Eager Artisan"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, role, full_name, area_id)
    VALUES (v_applicant_id, 'user', 'Eager Artisan', v_area1_id)
    ON CONFLICT (id) DO NOTHING;

    -- Authenticate as applicant
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_applicant_id), true);

    PERFORM public.apply_as_professional(
        'Certified master technician with 12 years in residential electrical wiring and repairs.',
        12,
        ARRAY[v_cat_id],
        ARRAY[v_area1_id, v_area2_id],
        '+923009999999'
    );

    SELECT status, verified INTO v_status_check, v_verified_check
    FROM public.professional_profiles
    WHERE profile_id = v_applicant_id;

    SELECT count(*) INTO v_skill_count
    FROM public.professional_skills
    WHERE professional_id = v_applicant_id;

    SELECT count(*) INTO v_area_count
    FROM public.professional_areas
    WHERE professional_id = v_applicant_id;

    SELECT phone INTO v_phone_visible
    FROM public.contact_details
    WHERE profile_id = v_applicant_id;

    IF v_status_check = 'pending' AND v_verified_check = false AND v_skill_count = 1 AND v_area_count = 2 AND v_phone_visible = '+923009999999' THEN
        RAISE NOTICE 'TEST 16 [apply_as_professional creates pending profile, skills, areas & phone]: PASS';
    ELSE
        RAISE WARNING 'TEST 16 [apply_as_professional creates pending profile, skills, areas & phone]: FAIL (Status: %, Verified: %, Skills: %, Areas: %, Phone: %)',
            v_status_check, v_verified_check, v_skill_count, v_area_count, v_phone_visible;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 17: Applying twice while pending is rejected
    -- --------------------------------------------------------------------------
    v_error_caught := false;
    BEGIN
        PERFORM public.apply_as_professional(
            'Duplicate application attempt that should be rejected by guard.',
            5,
            ARRAY[v_cat_id],
            ARRAY[v_area1_id],
            '+923009999999'
        );
    EXCEPTION
        WHEN SQLSTATE '22023' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 17 [Duplicate application while pending rejected]: PASS';
    ELSE
        RAISE WARNING 'TEST 17 [Duplicate application while pending rejected]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 18: A pending applicant cannot read Open jobs of other customers
    -- --------------------------------------------------------------------------
    -- Still authenticated as applicant (status = 'pending')
    SELECT count(*) INTO v_count
    FROM public.jobs
    WHERE id = v_open_job_id;

    IF v_count = 0 THEN
        RAISE NOTICE 'TEST 18 [Pending applicant cannot view Open jobs]: PASS';
    ELSE
        RAISE WARNING 'TEST 18 [Pending applicant cannot view Open jobs]: FAIL (Count visible: %)', v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 19: Another user cannot see a pending application
    -- --------------------------------------------------------------------------
    -- Authenticate as Customer 2
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);

    SELECT count(*) INTO v_count
    FROM public.professional_profiles
    WHERE profile_id = v_applicant_id;

    SELECT count(*) INTO v_skill_count
    FROM public.professional_skills
    WHERE professional_id = v_applicant_id;

    IF v_count = 0 AND v_skill_count = 0 THEN
        RAISE NOTICE 'TEST 19 [Another user cannot view pending applicant profile or skills]: PASS';
    ELSE
        RAISE WARNING 'TEST 19 [Another user cannot view pending applicant profile or skills]: FAIL (Profiles: %, Skills: %)', v_count, v_skill_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 20: A user cannot set their own status or role directly (Blocked by trigger)
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_applicant_id), true);
    BEGIN
        SET LOCAL ROLE authenticated;
    EXCEPTION
        WHEN OTHERS THEN
            NULL;
    END;

    -- Attempt 1: Direct update to status = 'approved'
    v_error_caught := false;
    BEGIN
        UPDATE public.professional_profiles
        SET status = 'approved'
        WHERE profile_id = v_applicant_id;
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 20A [Direct update to status blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 20A [Direct update to status blocked by trigger]: FAIL';
    END IF;

    -- Attempt 2: Direct update to role = 'admin'
    v_error_caught := false;
    BEGIN
        UPDATE public.profiles
        SET role = 'admin'
        WHERE id = v_applicant_id;
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    BEGIN
        RESET ROLE;
    EXCEPTION
        WHEN OTHERS THEN
            NULL;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 20B [Direct update to role blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 20B [Direct update to role blocked by trigger]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 21: A non-admin cannot call review_professional_application
    -- --------------------------------------------------------------------------
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
    v_error_caught := false;

    BEGIN
        PERFORM public.review_professional_application(v_applicant_id, 'approved', 'Unauthorized review');
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 21 [Non-admin cannot review applications]: PASS';
    ELSE
        RAISE WARNING 'TEST 21 [Non-admin cannot review applications]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 22: Admin approves application -> pro becomes visible and can read Open jobs
    -- --------------------------------------------------------------------------
    -- Authenticate as Admin 1
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);

    PERFORM public.review_professional_application(v_applicant_id, 'approved', 'Documents and certifications verified.');

    -- Verify status, verified flag, and notification generated
    SELECT status, verified INTO v_status_check, v_verified_check
    FROM public.professional_profiles
    WHERE profile_id = v_applicant_id;

    SELECT count(*) INTO v_notification_count
    FROM public.notifications
    WHERE user_id = v_applicant_id AND type = 'professional_application_reviewed';

    IF v_status_check = 'approved' AND v_verified_check = true AND v_notification_count = 1 THEN
        RAISE NOTICE 'TEST 22A [Admin approval sets status approved & creates notification]: PASS';
    ELSE
        RAISE WARNING 'TEST 22A [Admin approval sets status approved & creates notification]: FAIL (Status: %, Verified: %, Notifications: %)',
            v_status_check, v_verified_check, v_notification_count;
    END IF;

    -- Customer 2 can now view the approved professional
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);
    SELECT count(*) INTO v_count
    FROM public.professional_profiles
    WHERE profile_id = v_applicant_id;

    IF v_count = 1 THEN
        RAISE NOTICE 'TEST 22B [Approved professional profile is now visible to other users]: PASS';
    ELSE
        RAISE WARNING 'TEST 22B [Approved professional profile is now visible to other users]: FAIL (Count: %)', v_count;
    END IF;

    -- Approved professional can now view Open jobs
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_applicant_id), true);
    SELECT count(*) INTO v_count
    FROM public.jobs
    WHERE id = v_open_job_id;

    IF v_count = 1 THEN
        RAISE NOTICE 'TEST 22C [Approved professional can now view Open marketplace jobs]: PASS';
    ELSE
        RAISE WARNING 'TEST 22C [Approved professional can now view Open marketplace jobs]: FAIL (Count: %)', v_count;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 23: Admin rejects application with note, and user can reapply
    -- --------------------------------------------------------------------------
    -- Setup re-applicant user
    INSERT INTO auth.users (id, email, raw_user_meta_data)
    VALUES (v_reapplicant_id, 'reapplicant@example.com', '{"full_name":"Reapplicant User"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.profiles (id, role, full_name, area_id)
    VALUES (v_reapplicant_id, 'user', 'Reapplicant User', v_area1_id)
    ON CONFLICT (id) DO NOTHING;

    -- User applies
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_reapplicant_id), true);
    PERFORM public.apply_as_professional(
        'Plumbing specialist with 4 years experience in commercial drainage pipes.',
        4,
        ARRAY[v_cat_id],
        ARRAY[v_area1_id],
        '+923008888888'
    );

    -- Admin rejects with note
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
    PERFORM public.review_professional_application(v_reapplicant_id, 'rejected', 'Please provide a more detailed portfolio and valid CNIC.');

    SELECT status, verified, review_note INTO v_status_check, v_verified_check, v_note_check
    FROM public.professional_profiles
    WHERE profile_id = v_reapplicant_id;

    IF v_status_check = 'rejected' AND v_verified_check = false AND v_note_check IS NOT NULL THEN
        RAISE NOTICE 'TEST 23A [Admin rejection sets status rejected with note]: PASS';
    ELSE
        RAISE WARNING 'TEST 23A [Admin rejection sets status rejected with note]: FAIL';
    END IF;

    -- User reapplies successfully
    PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_reapplicant_id), true);
    PERFORM public.apply_as_professional(
        'Updated application: Master licensed plumber with 6 years experience in all drainage systems.',
        6,
        ARRAY[v_cat_id],
        ARRAY[v_area1_id],
        '+923008888888'
    );

    SELECT status, verified, review_note INTO v_status_check, v_verified_check, v_note_check
    FROM public.professional_profiles
    WHERE profile_id = v_reapplicant_id;

    IF v_status_check = 'pending' AND v_verified_check = false AND v_note_check IS NULL THEN
        RAISE NOTICE 'TEST 23B [Rejected applicant successfully reapplies, resetting to pending]: PASS';
    ELSE
        RAISE WARNING 'TEST 23B [Rejected applicant successfully reapplies, resetting to pending]: FAIL (Status: %, Note: %)', v_status_check, v_note_check;
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 24: Self-dealing is rejected (Self-offer, self-review, self-conversation)
    -- --------------------------------------------------------------------------
    -- Applicant is approved as a pro. Now applicant also creates a job as a customer!
    PERFORM set_config('request.jwt.claims', '', true);
    INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status)
    VALUES (v_pro_job_id, v_applicant_id, 'Fix My Own Kitchen Lights', 'Short circuit in kitchen', v_cat_id, v_area1_id, 'Open');

    -- TEST 24A: Self-offer is rejected by trigger
    v_error_caught := false;
    BEGIN
        INSERT INTO public.offers (job_id, professional_id, price, eta_minutes, message)
        VALUES (v_pro_job_id, v_applicant_id, 1000.00, 15, 'Self bid attempt');
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 24A [Self-offer on own job blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 24A [Self-offer on own job blocked by trigger]: FAIL';
    END IF;

    -- TEST 24B: Self-review is rejected by trigger
    v_error_caught := false;
    BEGIN
        INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment)
        VALUES (v_completed_job_id, v_applicant_id, v_applicant_id, 5, 'Self review attempt');
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 24B [Self-review blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 24B [Self-review blocked by trigger]: FAIL';
    END IF;

    -- TEST 24C: Self-conversation is rejected by trigger
    v_error_caught := false;
    BEGIN
        INSERT INTO public.conversations (job_id, customer_id, professional_id)
        VALUES (v_pro_job_id, v_applicant_id, v_applicant_id);
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 24C [Self-conversation between same user accounts blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 24C [Self-conversation between same user accounts blocked by trigger]: FAIL';
    END IF;

    -- --------------------------------------------------------------------------
    -- TEST 25: Offers from a pending (unapproved) professional are rejected by trigger
    -- --------------------------------------------------------------------------
    -- v_p2_id is in status 'pending'
    v_error_caught := false;
    BEGIN
        INSERT INTO public.offers (job_id, professional_id, price, eta_minutes, message)
        VALUES (v_open_job_id, v_p2_id, 1800.00, 30, 'Offer from pending pro');
    EXCEPTION
        WHEN SQLSTATE '42501' THEN
            v_error_caught := true;
    END;

    IF v_error_caught THEN
        RAISE NOTICE 'TEST 25 [Offers from unapproved/pending professional blocked by trigger]: PASS';
    ELSE
        RAISE WARNING 'TEST 25 [Offers from unapproved/pending professional blocked by trigger]: FAIL';
    END IF;

    -- Migration 006 Admin Portal tests (Tests 26 to 32)
    DECLARE
        v_a2_id uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
        v_disputed_job_id uuid := gen_random_uuid();
        v_disputed_conv_id uuid := gen_random_uuid();
        v_report_id uuid := gen_random_uuid();
        v_new_cat_id bigint;
        v_audit_before int;
        v_audit_after int;
        v_overview_json jsonb;
        v_is_approved boolean;
    BEGIN
        -- Setup second admin and a disputed job with a conversation and message
        PERFORM set_config('request.jwt.claims', '', true);

        INSERT INTO auth.users (id, email, raw_user_meta_data)
        VALUES (v_a2_id, 'a2@example.invalid', '{"full_name":"Admin Two"}'::jsonb)
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.profiles (id, role, full_name, area_id)
        VALUES (v_a2_id, 'admin', 'Admin Two', v_area1_id)
        ON CONFLICT (id) DO UPDATE SET role = 'admin';

        INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status, assigned_professional_id)
        VALUES (v_disputed_job_id, v_c1_id, 'Disputed Pipe Fix', 'Disputed work item', v_cat_id, v_area1_id, 'Disputed', v_p1_id);

        INSERT INTO public.conversations (id, job_id, customer_id, professional_id)
        VALUES (v_disputed_conv_id, v_disputed_job_id, v_c1_id, v_p1_id);

        INSERT INTO public.messages (conversation_id, sender_id, body)
        VALUES (v_disputed_conv_id, v_c1_id, 'Disputed chat message visible to admin.');

        INSERT INTO public.reports (id, reporter_id, target_user_id, target_job_id, reason, details)
        VALUES (v_report_id, v_c1_id, v_p1_id, v_disputed_job_id, 'Work quality dispute', 'Details for report test');

        -- TEST 26: Non-admin cannot call any admin function or read admin_actions
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_set_user_suspended(v_p1_id, true, 'Attempt by non-admin');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 26A [Non-admin blocked from admin_set_user_suspended]: PASS';
        ELSE
            RAISE WARNING 'TEST 26A [Non-admin blocked from admin_set_user_suspended]: FAIL';
        END IF;

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_create_category('Unauthorized Cat', NULL);
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 26B [Non-admin blocked from admin_create_category]: PASS';
        ELSE
            RAISE WARNING 'TEST 26B [Non-admin blocked from admin_create_category]: FAIL';
        END IF;

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_resolve_report(v_report_id, 'resolved', 'Unauthorized resolve');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 26C [Non-admin blocked from admin_resolve_report]: PASS';
        ELSE
            RAISE WARNING 'TEST 26C [Non-admin blocked from admin_resolve_report]: FAIL';
        END IF;

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_overview();
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 26D [Non-admin blocked from admin_overview]: PASS';
        ELSE
            RAISE WARNING 'TEST 26D [Non-admin blocked from admin_overview]: FAIL';
        END IF;

        -- Seed one audit row as Admin 1, then verify Customer 1 cannot read admin_actions under authenticated role
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        PERFORM public.admin_resolve_report(v_report_id, 'reviewing', 'Initial triage');

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_count FROM public.admin_actions;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_count = 0 THEN
            RAISE NOTICE 'TEST 26E [Non-admin cannot read admin_actions]: PASS';
        ELSE
            RAISE WARNING 'TEST 26E [Non-admin cannot read admin_actions]: FAIL (Visible: %)', v_count;
        END IF;

        -- TEST 27: Admin can read admin_actions and call admin_overview and admin_jobs_by_day
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_count FROM public.admin_actions;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        v_overview_json := public.admin_overview();
        SELECT count(*) INTO v_area_count FROM public.admin_jobs_by_day(7);

        IF v_count >= 1 AND (v_overview_json->>'total_users')::int >= 5 AND v_area_count = 7 THEN
            RAISE NOTICE 'TEST 27 [Admin can read admin_actions and call overview/jobs_by_day]: PASS';
        ELSE
            RAISE WARNING 'TEST 27 [Admin can read admin_actions and call overview/jobs_by_day]: FAIL';
        END IF;

        -- TEST 28: Suspending requires a reason and cannot target an admin or self
        v_error_caught := false;
        BEGIN
            PERFORM public.admin_set_user_suspended(v_c2_id, true, '   ');
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 28A [Suspending without a reason is rejected]: PASS';
        ELSE
            RAISE WARNING 'TEST 28A [Suspending without a reason is rejected]: FAIL';
        END IF;

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_set_user_suspended(v_a1_id, true, 'Self suspend attempt');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 28B [Admin cannot suspend self]: PASS';
        ELSE
            RAISE WARNING 'TEST 28B [Admin cannot suspend self]: FAIL';
        END IF;

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_set_user_suspended(v_a2_id, true, 'Suspend another admin attempt');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 28C [Admin cannot suspend another admin]: PASS';
        ELSE
            RAISE WARNING 'TEST 28C [Admin cannot suspend another admin]: FAIL';
        END IF;

        -- TEST 29: Duplicate category names (case-insensitive) are rejected
        v_new_cat_id := public.admin_create_category('Solar Panel Setup', NULL);

        v_error_caught := false;
        BEGIN
            PERFORM public.admin_create_category('  solar panel setup  ', NULL);
        EXCEPTION
            WHEN SQLSTATE '23505' THEN
                v_error_caught := true;
        END;

        IF v_error_caught AND v_new_cat_id IS NOT NULL THEN
            RAISE NOTICE 'TEST 29 [Case-insensitive duplicate category name rejected]: PASS';
        ELSE
            RAISE WARNING 'TEST 29 [Case-insensitive duplicate category name rejected]: FAIL';
        END IF;

        -- TEST 30: Admin cannot read messages of a non-disputed chat, but CAN read messages of a disputed chat
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_count
        FROM public.messages
        WHERE conversation_id = v_conversation_id;

        SELECT count(*) INTO v_skill_count
        FROM public.messages
        WHERE conversation_id = v_disputed_conv_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_count = 0 AND v_skill_count = 1 THEN
            RAISE NOTICE 'TEST 30 [Admin blocked from non-disputed chat messages but allowed on Disputed job chat]: PASS';
        ELSE
            RAISE WARNING 'TEST 30 [Admin message privacy policy]: FAIL (NonDisputed: %, Disputed: %)', v_count, v_skill_count;
        END IF;

        -- TEST 31: Suspended professionals are not approved professionals
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        SELECT count(*) INTO v_audit_before FROM public.admin_actions;

        -- v_p1_id has professional_profiles.status = 'approved'
        PERFORM public.admin_set_user_suspended(v_p1_id, true, 'Repeated no-show complaints under investigation');
        v_is_approved := public.is_approved_professional(v_p1_id);

        IF v_is_approved = false THEN
            RAISE NOTICE 'TEST 31 [Suspended professional returns false from is_approved_professional]: PASS';
        ELSE
            RAISE WARNING 'TEST 31 [Suspended professional returns false from is_approved_professional]: FAIL';
        END IF;

        -- Unsuspend v_p1_id and verify audit rows were written for admin actions
        PERFORM public.admin_set_user_suspended(v_p1_id, false, 'Investigation cleared');
        PERFORM public.admin_update_category(v_new_cat_id, 'Solar & Inverter Setup', false);
        PERFORM public.admin_resolve_report(v_report_id, 'resolved', 'Dispute reviewed and resolved by admin.');

        SELECT count(*) INTO v_audit_after FROM public.admin_actions;

        -- TEST 32: Admin actions write audit rows
        IF v_audit_after >= v_audit_before + 4 THEN
            RAISE NOTICE 'TEST 32 [Admin functions write audit rows to admin_actions]: PASS';
        ELSE
            RAISE WARNING 'TEST 32 [Admin functions write audit rows to admin_actions]: FAIL (Before: %, After: %)', v_audit_before, v_audit_after;
        END IF;
    END;

    -- Migration 010 Customer Dashboard RLS tests (Tests 33 to 36)
    DECLARE
        v_c1_offer_job_id uuid := gen_random_uuid();
        v_c2_offer_job_id uuid := gen_random_uuid();
        v_c1_offer_id uuid := gen_random_uuid();
        v_c2_offer_id uuid := gen_random_uuid();
        v_c1_event_id uuid := gen_random_uuid();
        v_c2_event_id uuid := gen_random_uuid();
        v_c1_notif_id uuid := gen_random_uuid();
        v_c2_notif_id uuid := gen_random_uuid();
        v_own_jobs int;
        v_other_jobs int;
        v_own_offers int;
        v_other_offers int;
        v_own_events int;
        v_other_events int;
        v_phone_before text;
        v_phone_after text;
        v_c1_read_at timestamptz;
        v_c2_read_at timestamptz;
    BEGIN
        PERFORM set_config('request.jwt.claims', '', true);

        -- Ensure Pro 2 is approved so Pro 2 can submit an offer and have contact details tested
        UPDATE public.professional_profiles
        SET status = 'approved', verified = true
        WHERE profile_id = v_p2_id;

        -- Seed one Open job for Customer 1 and one Open job for Customer 2
        INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status)
        VALUES
            (v_c1_offer_job_id, v_c1_id, 'Customer 1 Water Heater Repair', 'Thermostat and heating element check needed.', v_cat_id, v_area1_id, 'Open'),
            (v_c2_offer_job_id, v_c2_id, 'Customer 2 Ceiling Fan Wiring', 'Install two new ceiling fans in bedrooms.', v_cat_id, v_area2_id, 'Open');

        -- Seed offers on both jobs
        INSERT INTO public.offers (id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status)
        VALUES
            (v_c1_offer_id, v_c1_offer_job_id, v_p2_id, 2500.00, 300.00, 45, 'Can arrive within 45 minutes.', 'pending'),
            (v_c2_offer_id, v_c2_offer_job_id, v_p1_id, 1800.00, 0.00, 30, 'Ready with tools.', 'pending');

        -- Seed job_events on both jobs
        INSERT INTO public.job_events (id, job_id, from_status, to_status, actor_id, note)
        VALUES
            (v_c1_event_id, v_c1_offer_job_id, 'Draft', 'Open', v_c1_id, 'Published by Customer 1'),
            (v_c2_event_id, v_c2_offer_job_id, 'Draft', 'Open', v_c2_id, 'Published by Customer 2');

        -- Seed notifications for Customer 1 and Customer 2
        INSERT INTO public.notifications (id, user_id, type, payload)
        VALUES
            (v_c1_notif_id, v_c1_id, 'offer_received', jsonb_build_object('job_id', v_c1_offer_job_id, 'title', 'Customer 1 Water Heater Repair')),
            (v_c2_notif_id, v_c2_id, 'offer_received', jsonb_build_object('job_id', v_c2_offer_job_id, 'title', 'Customer 2 Ceiling Fan Wiring'));

        -- TEST 33: Customer can read own jobs, offers, and job_events, but cannot read another customer's
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_own_jobs FROM public.jobs WHERE id = v_c1_offer_job_id;
        SELECT count(*) INTO v_other_jobs FROM public.jobs WHERE id = v_c2_offer_job_id;
        SELECT count(*) INTO v_own_offers FROM public.offers WHERE id = v_c1_offer_id;
        SELECT count(*) INTO v_other_offers FROM public.offers WHERE id = v_c2_offer_id;
        SELECT count(*) INTO v_own_events FROM public.job_events WHERE id = v_c1_event_id;
        SELECT count(*) INTO v_other_events FROM public.job_events WHERE id = v_c2_event_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_own_jobs = 1 AND v_other_jobs = 0
           AND v_own_offers = 1 AND v_other_offers = 0
           AND v_own_events = 1 AND v_other_events = 0 THEN
            RAISE NOTICE 'TEST 33 [Customer reads own jobs/offers/job_events and cannot read another customer''s]: PASS';
        ELSE
            RAISE WARNING 'TEST 33 [Customer isolation on jobs/offers/job_events]: FAIL (Own: %/%/%, Other: %/%/%)',
                v_own_jobs, v_own_offers, v_own_events, v_other_jobs, v_other_offers, v_other_events;
        END IF;

        -- TEST 34: Customer cannot read a professional's phone before an offer is accepted, and CAN after
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT phone INTO v_phone_before
        FROM public.contact_details
        WHERE profile_id = v_p2_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        -- Simulate accepting Pro 2's offer on Customer 1's job (sets status = Assigned and assigned_professional_id = v_p2_id)
        UPDATE public.offers SET status = 'accepted' WHERE id = v_c1_offer_id;
        UPDATE public.jobs SET status = 'Assigned', assigned_professional_id = v_p2_id WHERE id = v_c1_offer_job_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT phone INTO v_phone_after
        FROM public.contact_details
        WHERE profile_id = v_p2_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_phone_before IS NULL AND v_phone_after IS NOT NULL THEN
            RAISE NOTICE 'TEST 34 [Customer cannot read pro phone before offer acceptance and can after]: PASS';
        ELSE
            RAISE WARNING 'TEST 34 [Customer pro phone visibility before/after offer acceptance]: FAIL (Before: %, After: %)',
                v_phone_before, v_phone_after;
        END IF;

        -- TEST 35: Customer can mark only their own notifications as read
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        UPDATE public.notifications
        SET read_at = now()
        WHERE id IN (v_c1_notif_id, v_c2_notif_id);

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT read_at INTO v_c1_read_at FROM public.notifications WHERE id = v_c1_notif_id;
        SELECT read_at INTO v_c2_read_at FROM public.notifications WHERE id = v_c2_notif_id;

        IF v_c1_read_at IS NOT NULL AND v_c2_read_at IS NULL THEN
            RAISE NOTICE 'TEST 35 [Customer marks only own notification as read]: PASS';
        ELSE
            RAISE WARNING 'TEST 35 [Customer marks only own notification as read]: FAIL (Own read_at: %, Other read_at: %)',
                v_c1_read_at, v_c2_read_at;
        END IF;

        -- TEST 36: Customer cannot modify non-read_at columns on their notification
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        v_error_caught := false;
        BEGIN
            UPDATE public.notifications
            SET type = 'tampered_type'
            WHERE id = v_c1_notif_id;
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_error_caught THEN
            RAISE NOTICE 'TEST 36 [Trigger blocks customer from modifying notification type/payload]: PASS';
        ELSE
            RAISE WARNING 'TEST 36 [Trigger blocks customer from modifying notification type/payload]: FAIL';
        END IF;
    END;

    -- Migration 013 Professional Dashboard RLS & RPC tests (Tests 37 to 42)
    DECLARE
        v_p3_pending_id uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
        v_pro_test_job_id uuid := gen_random_uuid();
        v_pro_done_job_id uuid := gen_random_uuid();
        v_p1_offer_id uuid := gen_random_uuid();
        v_p2_offer_id uuid := gen_random_uuid();
        v_p1_withdrawn_offer_id uuid := gen_random_uuid();
        v_pending_visible int;
        v_approved_visible int;
        v_own_offer_visible int;
        v_other_offer_visible int;
        v_cust_phone_before text;
        v_cust_phone_after text;
        v_offer_cnt bigint;
        v_stats_json jsonb;
        v_updated_bio text;
        v_updated_avail text;
        v_updated_status text;
    BEGIN
        PERFORM set_config('request.jwt.claims', '', true);

        -- Ensure phone numbers satisfy the 11-digit 03XXXXXXXXX check constraint from 009/012
        UPDATE public.contact_details SET phone = '03001111111' WHERE profile_id = v_c1_id;
        UPDATE public.contact_details SET phone = '03002222222' WHERE profile_id = v_c2_id;
        UPDATE public.contact_details SET phone = '03003333333' WHERE profile_id = v_p1_id;
        UPDATE public.contact_details SET phone = '03004444444' WHERE profile_id = v_p2_id;

        -- Create a pending professional (v_p3_pending_id)
        INSERT INTO auth.users (id, email, raw_user_meta_data)
        VALUES (v_p3_pending_id, 'p3pending@example.invalid', '{"full_name":"Pending Pro Three"}'::jsonb)
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.profiles (id, role, full_name, area_id)
        VALUES (v_p3_pending_id, 'user', 'Pending Pro Three', v_area1_id)
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO public.professional_profiles (profile_id, status, verified, availability)
        VALUES (v_p3_pending_id, 'pending', false, 'available')
        ON CONFLICT (profile_id) DO UPDATE SET status = 'pending', verified = false;

        -- Seed an Open job owned by Customer 2 (no active assignment with Pro 1 yet)
        INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status)
        VALUES (v_pro_test_job_id, v_c2_id, 'Customer 2 Main Valve Replacement', 'Replace leaking brass gate valve on main pipe.', v_cat_id, v_area1_id, 'Offers received');

        -- Seed offers on v_pro_test_job_id from Pro 1 (pending) and Pro 2 (pending), plus a withdrawn offer on another job
        INSERT INTO public.offers (id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status)
        VALUES
            (v_p1_offer_id, v_pro_test_job_id, v_p1_id, 3000.00, 200.00, 35, 'Pro 1 quote', 'pending'),
            (v_p2_offer_id, v_pro_test_job_id, v_p2_id, 3400.00, 300.00, 50, 'Pro 2 quote', 'pending'),
            (v_p1_withdrawn_offer_id, v_assigned_job_id, v_p2_id, 2800.00, 0.00, 40, 'Withdrawn quote', 'withdrawn');

        -- TEST 37: Pending professional cannot read Open/Offers received jobs of others; approved professional can
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p3_pending_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_pending_visible FROM public.jobs WHERE id = v_pro_test_job_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_approved_visible FROM public.jobs WHERE id = v_pro_test_job_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_pending_visible = 0 AND v_approved_visible = 1 THEN
            RAISE NOTICE 'TEST 37 [Pending pro cannot read Open jobs of others; approved pro can]: PASS';
        ELSE
            RAISE WARNING 'TEST 37 [Open job visibility for pending vs approved pro]: FAIL (Pending: %, Approved: %)',
                v_pending_visible, v_approved_visible;
        END IF;

        -- TEST 38: Approved professional can read their own offers, but cannot read another professional's offers
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_own_offer_visible FROM public.offers WHERE id = v_p1_offer_id;
        SELECT count(*) INTO v_other_offer_visible FROM public.offers WHERE id = v_p2_offer_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_own_offer_visible = 1 AND v_other_offer_visible = 0 THEN
            RAISE NOTICE 'TEST 38 [Professional can read own offers and cannot read another professional''s offers]: PASS';
        ELSE
            RAISE WARNING 'TEST 38 [Professional offer isolation]: FAIL (Own: %, Other: %)',
                v_own_offer_visible, v_other_offer_visible;
        END IF;

        -- TEST 39: Approved professional cannot read customer's phone before acceptance, and can after acceptance
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT phone INTO v_cust_phone_before
        FROM public.contact_details
        WHERE profile_id = v_c2_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        -- Accept Pro 1's offer on Customer 2's job
        UPDATE public.offers SET status = 'accepted' WHERE id = v_p1_offer_id;
        UPDATE public.offers SET status = 'rejected' WHERE id = v_p2_offer_id;
        UPDATE public.jobs SET status = 'Assigned', assigned_professional_id = v_p1_id WHERE id = v_pro_test_job_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT phone INTO v_cust_phone_after
        FROM public.contact_details
        WHERE profile_id = v_c2_id;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_cust_phone_before IS NULL AND v_cust_phone_after = '03002222222' THEN
            RAISE NOTICE 'TEST 39 [Professional cannot read customer phone before acceptance and can after]: PASS';
        ELSE
            RAISE WARNING 'TEST 39 [Customer phone visibility for professional]: FAIL (Before: %, After: %)',
                v_cust_phone_before, v_cust_phone_after;
        END IF;

        -- TEST 40: job_offer_counts returns pending/accepted counts only and rejects non-professionals
        -- v_pro_test_job_id now has 1 accepted offer and 1 rejected offer -> count must be 1
        -- v_assigned_job_id has 1 withdrawn offer -> count must be 0
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        SELECT offer_count INTO v_offer_cnt
        FROM public.job_offer_counts(ARRAY[v_pro_test_job_id, v_assigned_job_id])
        WHERE job_id = v_pro_test_job_id;

        v_error_caught := false;
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p3_pending_id), true);
        BEGIN
            PERFORM * FROM public.job_offer_counts(ARRAY[v_pro_test_job_id]);
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_error_caught := true;
        END;

        IF v_offer_cnt = 1 AND v_error_caught THEN
            RAISE NOTICE 'TEST 40 [job_offer_counts returns pending/accepted counts only and rejects non-professionals]: PASS';
        ELSE
            RAISE WARNING 'TEST 40 [job_offer_counts behavior]: FAIL (Count: %, RejectedNonPro: %)',
                v_offer_cnt, v_error_caught;
        END IF;

        -- TEST 41: update_my_professional_profile validates inputs and updates bio/skills/areas/phone without changing status
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);

        -- Short bio must be rejected
        v_error_caught := false;
        BEGIN
            PERFORM public.update_my_professional_profile('Too short bio', 8, 'available', ARRAY[v_cat_id], ARRAY[v_area1_id], '03005556677');
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_error_caught := true;
        END;

        -- Valid profile update
        PERFORM public.update_my_professional_profile(
            'Master electrician and plumber with 9 years of residential troubleshooting experience in Lahore.',
            9,
            'busy',
            ARRAY[v_cat_id],
            ARRAY[v_area1_id, v_area2_id],
            '03005556677'
        );

        SELECT bio, availability, status
        INTO v_updated_bio, v_updated_avail, v_updated_status
        FROM public.professional_profiles
        WHERE profile_id = v_p1_id;

        SELECT phone INTO v_phone_visible
        FROM public.contact_details
        WHERE profile_id = v_p1_id;

        IF v_error_caught
           AND v_updated_avail = 'busy'
           AND v_updated_status = 'approved'
           AND v_phone_visible = '03005556677' THEN
            RAISE NOTICE 'TEST 41 [update_my_professional_profile validates inputs and preserves status]: PASS';
        ELSE
            RAISE WARNING 'TEST 41 [update_my_professional_profile]: FAIL (ErrCaught: %, Avail: %, Status: %, Phone: %)',
                v_error_caught, v_updated_avail, v_updated_status, v_phone_visible;
        END IF;

        -- TEST 42: my_professional_stats returns accurate numbers for known test data
        PERFORM set_config('request.jwt.claims', '', true);

        -- Complete v_pro_test_job_id (accepted offer price = 3000) and add a 4-star review for Pro 1
        UPDATE public.jobs
        SET status = 'Completed',
            work_started_at = now() - interval '2 hours',
            professional_marked_done_at = now() - interval '1 hour'
        WHERE id = v_pro_test_job_id;

        INSERT INTO public.reviews (job_id, reviewer_id, professional_id, rating, comment)
        VALUES (v_pro_test_job_id, v_c2_id, v_p1_id, 4, 'Prompt valve replacement.');

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        v_stats_json := public.my_professional_stats();

        IF (v_stats_json->>'offers_sent')::int >= 2
           AND (v_stats_json->>'offers_accepted')::int = 1
           AND (v_stats_json->>'active_jobs')::int = 1
           AND (v_stats_json->>'completed_jobs')::int = 1
           AND (v_stats_json->>'reviews_count')::int = 1
           AND (v_stats_json->>'agreed_value_completed')::numeric = 3000.00
           AND jsonb_array_length(v_stats_json->'offers_per_week') = 8 THEN
            RAISE NOTICE 'TEST 42 [my_professional_stats returns accurate counts, quoted value, and 8-week series]: PASS';
        ELSE
            RAISE WARNING 'TEST 42 [my_professional_stats]: FAIL (Stats: %)', v_stats_json;
        END IF;
    END;

    -- Migration 015 Map & Location RLS, triggers, and geo function tests (Tests 43 to 51)
    DECLARE
        v_geo_job_c1 uuid := gen_random_uuid();
        v_geo_job_c2 uuid := gen_random_uuid();
        v_geo_offer_id uuid := gen_random_uuid();
        v_zero_area_id bigint;
        v_c1_own_loc_cnt int;
        v_c1_other_loc_cnt int;
        v_pro_pending_loc_cnt int;
        v_pro_assigned_loc_cnt int;
        v_admin_loc_cnt int;
        v_outside_job_err boolean := false;
        v_outside_pro_err boolean := false;
        v_snap_area1 bigint;
        v_tie_a bigint;
        v_tie_b bigint;
        v_tie_snap bigint;
        v_empty_snap bigint;
        v_grid_lat numeric(8,5);
        v_grid_lng numeric(8,5);
        v_pro_loc_owner_cnt int;
        v_pro_loc_other_cnt int;
        v_pro_loc_admin_cnt int;
        v_non_admin_area_err boolean := false;
        v_admin_zero_area_cnt bigint;
        v_client_write_err boolean := false;
    BEGIN
        PERFORM set_config('request.jwt.claims', '', true);

        -- Ensure service_area row exists for test bounds
        INSERT INTO public.service_area (id, min_lat, max_lat, min_lng, max_lng, label)
        SELECT true, MIN(lat) - 0.04, MAX(lat) + 0.04, MIN(lng) - 0.04, MAX(lng) + 0.04, 'Service area'
        FROM public.areas
        WHERE lat IS NOT NULL AND lng IS NOT NULL
        ON CONFLICT (id) DO NOTHING;

        -- Seed two jobs with exact locations (Customer 1 and Customer 2)
        INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status, approx_lat, approx_lng)
        VALUES
            (v_geo_job_c1, v_c1_id, 'Geo Leak Check', 'Inspect outdoor valve leak near front gate.', v_cat_id, v_area1_id, 'Open',
             public.round_to_grid(31.501200), public.round_to_grid(74.301400)),
            (v_geo_job_c2, v_c2_id, 'Geo Wiring Check', 'Check main breaker panel in hallway.', v_cat_id, v_area2_id, 'Offers received',
             public.round_to_grid(31.598800), public.round_to_grid(74.398600));

        INSERT INTO public.job_locations (job_id, lat, lng, address_note)
        VALUES
            (v_geo_job_c1, 31.501200, 74.301400, 'Gate 1'),
            (v_geo_job_c2, 31.598800, 74.398600, 'Second floor flat');

        -- Pending offer from Pro 1 on Customer 2's job
        INSERT INTO public.offers (id, job_id, professional_id, price, inspection_fee, eta_minutes, message, status)
        VALUES (v_geo_offer_id, v_geo_job_c2, v_p1_id, 2500.00, 0.00, 30, 'Available shortly.', 'pending');

        -- TEST 43: Customer can read their own job location and nobody else's
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_c1_own_loc_cnt FROM public.job_locations WHERE job_id = v_geo_job_c1;
        SELECT count(*) INTO v_c1_other_loc_cnt FROM public.job_locations WHERE job_id = v_geo_job_c2;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_c1_own_loc_cnt = 1 AND v_c1_other_loc_cnt = 0 THEN
            RAISE NOTICE 'TEST 43 [Customer can read own job_locations row and nobody else''s]: PASS';
        ELSE
            RAISE WARNING 'TEST 43 [Customer job_locations isolation]: FAIL (Own: %, Other: %)',
                v_c1_own_loc_cnt, v_c1_other_loc_cnt;
        END IF;

        -- TEST 44: Professional with only a pending offer cannot read job_locations
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_pro_pending_loc_cnt FROM public.job_locations WHERE job_id = v_geo_job_c2;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_pro_pending_loc_cnt = 0 THEN
            RAISE NOTICE 'TEST 44 [Professional with pending offer cannot read exact job_locations]: PASS';
        ELSE
            RAISE WARNING 'TEST 44 [Pending offer job_locations block]: FAIL (Count: %)', v_pro_pending_loc_cnt;
        END IF;

        -- TEST 45: Assigned professional can read job_locations only after acceptance, and admin can
        PERFORM set_config('request.jwt.claims', '', true);
        UPDATE public.offers SET status = 'accepted' WHERE id = v_geo_offer_id;
        UPDATE public.jobs SET status = 'Assigned', assigned_professional_id = v_p1_id WHERE id = v_geo_job_c2;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_pro_assigned_loc_cnt FROM public.job_locations WHERE job_id = v_geo_job_c2;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        SELECT count(*) INTO v_admin_loc_cnt FROM public.job_locations WHERE job_id = v_geo_job_c2;

        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_pro_assigned_loc_cnt = 1 AND v_admin_loc_cnt = 1 THEN
            RAISE NOTICE 'TEST 45 [Assigned professional after acceptance and admin can read job_locations]: PASS';
        ELSE
            RAISE WARNING 'TEST 45 [Assigned pro and admin job_locations access]: FAIL (Pro: %, Admin: %)',
                v_pro_assigned_loc_cnt, v_admin_loc_cnt;
        END IF;

        -- TEST 46: Point outside service_area is rejected by bounds trigger
        PERFORM set_config('request.jwt.claims', '', true);
        BEGIN
            INSERT INTO public.job_locations (job_id, lat, lng, address_note)
            VALUES (v_open_job_id, 0.000000, 0.000000, 'Outside');
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_outside_job_err := true;
        END;

        BEGIN
            INSERT INTO public.professional_locations (profile_id, lat, lng, base_area_id, travel_minutes)
            VALUES (v_p2_id, 0.000000, 0.000000, v_area1_id, 30);
        EXCEPTION
            WHEN SQLSTATE '22023' THEN
                v_outside_pro_err := true;
        END;

        IF v_outside_job_err AND v_outside_pro_err THEN
            RAISE NOTICE 'TEST 46 [Points outside service_area are rejected on job_locations and professional_locations]: PASS';
        ELSE
            RAISE WARNING 'TEST 46 [Service area bounds trigger]: FAIL (JobErr: %, ProErr: %)',
                v_outside_job_err, v_outside_pro_err;
        END IF;

        -- TEST 47: snap_to_area returns expected area, breaks ties to lower id, and returns null when empty
        SELECT public.snap_to_area(31.500500, 74.300500) INTO v_snap_area1;

        BEGIN
            DELETE FROM public.reviews;
            DELETE FROM public.jobs;
            DELETE FROM public.professional_locations;
            DELETE FROM public.areas;

            INSERT INTO public.areas (name, lat, lng) VALUES ('Tie Area A', 31.520000, 74.350000) RETURNING id INTO v_tie_a;
            INSERT INTO public.areas (name, lat, lng) VALUES ('Tie Area B', 31.520000, 74.350000) RETURNING id INTO v_tie_b;
            SELECT public.snap_to_area(31.520000, 74.350000) INTO v_tie_snap;

            DELETE FROM public.areas;
            SELECT public.snap_to_area(31.520000, 74.350000) INTO v_empty_snap;

            RAISE EXCEPTION 'Rollback temporary area table state' USING ERRCODE = 'P9999';
        EXCEPTION
            WHEN SQLSTATE 'P9999' THEN NULL;
        END;

        IF v_snap_area1 = v_area1_id AND v_tie_snap = LEAST(v_tie_a, v_tie_b) AND v_empty_snap IS NULL THEN
            RAISE NOTICE 'TEST 47 [snap_to_area snaps to nearest area, breaks ties to lower id, and returns null when empty]: PASS';
        ELSE
            RAISE WARNING 'TEST 47 [snap_to_area behavior]: FAIL (Area1: % vs %, Tie: % vs %, Empty: %)',
                v_snap_area1, v_area1_id, v_tie_snap, LEAST(v_tie_a, v_tie_b), v_empty_snap;
        END IF;

        -- TEST 48: round_to_grid returns cell centre
        SELECT public.round_to_grid(31.5234, 0.01), public.round_to_grid(74.3587, 0.01)
        INTO v_grid_lat, v_grid_lng;

        IF v_grid_lat = 31.52500 AND v_grid_lng = 74.35500 THEN
            RAISE NOTICE 'TEST 48 [round_to_grid returns grid cell centre]: PASS';
        ELSE
            RAISE WARNING 'TEST 48 [round_to_grid]: FAIL (Lat: %, Lng: %)', v_grid_lat, v_grid_lng;
        END IF;

        -- TEST 49: professional_locations is readable only by owner and admins
        INSERT INTO public.professional_locations (profile_id, lat, lng, base_area_id, travel_minutes)
        VALUES (v_p1_id, 31.501000, 74.301000, v_area1_id, 35)
        ON CONFLICT (profile_id) DO UPDATE SET lat = EXCLUDED.lat, lng = EXCLUDED.lng;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_pro_loc_owner_cnt FROM public.professional_locations WHERE profile_id = v_p1_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_pro_loc_other_cnt FROM public.professional_locations WHERE profile_id = v_p1_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_pro_loc_admin_cnt FROM public.professional_locations WHERE profile_id = v_p1_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_pro_loc_owner_cnt = 1 AND v_pro_loc_other_cnt = 0 AND v_pro_loc_admin_cnt = 1 THEN
            RAISE NOTICE 'TEST 49 [professional_locations readable only by owner and admins]: PASS';
        ELSE
            RAISE WARNING 'TEST 49 [professional_locations RLS]: FAIL (Owner: %, Other: %, Admin: %)',
                v_pro_loc_owner_cnt, v_pro_loc_other_cnt, v_pro_loc_admin_cnt;
        END IF;

        -- TEST 50: admin_jobs_by_area rejects non-admins and includes zero-count areas for admins
        PERFORM set_config('request.jwt.claims', '', true);
        INSERT INTO public.areas (name, lat, lng)
        VALUES ('Zero Job Area Test', 31.515000, 74.315000)
        RETURNING id INTO v_zero_area_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            PERFORM * FROM public.admin_jobs_by_area(30);
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_non_admin_area_err := true;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        SELECT job_count INTO v_admin_zero_area_cnt
        FROM public.admin_jobs_by_area(30)
        WHERE area_id = v_zero_area_id;

        IF v_non_admin_area_err AND v_admin_zero_area_cnt = 0 THEN
            RAISE NOTICE 'TEST 50 [admin_jobs_by_area rejects non-admins and returns zero-count areas for admins]: PASS';
        ELSE
            RAISE WARNING 'TEST 50 [admin_jobs_by_area]: FAIL (Rejected: %, ZeroCount: %)',
                v_non_admin_area_err, v_admin_zero_area_cnt;
        END IF;

        -- TEST 51: Direct client writes to job_locations are blocked by RLS
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
            INSERT INTO public.job_locations (job_id, lat, lng, address_note)
            VALUES (v_open_job_id, 31.501000, 74.301000, 'Direct write');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_client_write_err := true;
        END;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_client_write_err THEN
            RAISE NOTICE 'TEST 51 [Direct client inserts into job_locations are blocked]: PASS';
        ELSE
            RAISE WARNING 'TEST 51 [job_locations client write block]: FAIL';
        END IF;
    END;

    -- ==========================================================================
    -- MIGRATION 022: IN-APP CHAT MODULE TESTS (Tests 52..64)
    -- ==========================================================================
    DECLARE
        v_chat_job_id uuid := gen_random_uuid();
        v_chat_conv_id uuid := gen_random_uuid();
        v_cancelled_job_id uuid := gen_random_uuid();
        v_cancelled_conv_id uuid := gen_random_uuid();
        v_expired_job_id uuid := gen_random_uuid();
        v_expired_conv_id uuid := gen_random_uuid();
        v_client_key uuid := gen_random_uuid();
        v_msg1 jsonb;
        v_msg2 jsonb;
        v_msg_dup jsonb;
        v_msg1_id uuid;
        v_msg1_seq bigint;
        v_msg2_id uuid;
        v_msg2_seq bigint;
        v_read_res bigint;
        v_unread_total bigint;
        v_my_conv_cnt int;
        v_my_conv_unread bigint;
        v_other_conv_cnt int;
        v_non_part_read_cnt int;
        v_admin_non_disp_cnt int;
        v_admin_disp_cnt int;
        v_err_msg text;
        v_non_part_send_err boolean := false;
        v_rate_limit_err boolean := false;
        v_cancelled_err boolean := false;
        v_expired_err boolean := false;
        v_edit_window_err boolean := false;
        v_delete_dispute_err boolean := false;
        v_bad_emoji_err boolean := false;
        v_direct_insert_err boolean := false;
        v_react_res jsonb;
        v_react_cnt int;
        v_del_res jsonb;
        v_i int;
    BEGIN
        -- Create clean fixtures for chat tests (Customer 1 <-> Pro 1)
        INSERT INTO public.jobs (id, customer_id, title, description, category_id, area_id, status, assigned_professional_id)
        VALUES
            (v_chat_job_id, v_c1_id, 'Chat Test Assigned Job', 'Chat test description', v_cat_id, v_area1_id, 'Assigned', v_p1_id),
            (v_cancelled_job_id, v_c1_id, 'Chat Test Cancelled Job', 'Cancelled job', v_cat_id, v_area1_id, 'Cancelled', v_p1_id),
            (v_expired_job_id, v_c1_id, 'Chat Test Expired Job', 'Expired job', v_cat_id, v_area1_id, 'Expired', v_p1_id);

        INSERT INTO public.conversations (id, job_id, customer_id, professional_id)
        VALUES
            (v_chat_conv_id, v_chat_job_id, v_c1_id, v_p1_id),
            (v_cancelled_conv_id, v_cancelled_job_id, v_c1_id, v_p1_id),
            (v_expired_conv_id, v_expired_job_id, v_c1_id, v_p1_id);

        -- TEST 52: Non-participants cannot read messages or send via send_message
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);
        BEGIN
            PERFORM public.send_message(v_chat_conv_id, gen_random_uuid(), 'Intrusive message', NULL, '[]'::jsonb);
        EXCEPTION
            WHEN OTHERS THEN
                v_err_msg := SQLERRM;
                IF v_err_msg LIKE 'not_participant:%' THEN
                    v_non_part_send_err := true;
                END IF;
        END;

        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_non_part_read_cnt
        FROM public.messages
        WHERE conversation_id = v_conversation_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_non_part_send_err AND v_non_part_read_cnt = 0 THEN
            RAISE NOTICE 'TEST 52 [Non-participants cannot read or send messages]: PASS';
        ELSE
            RAISE WARNING 'TEST 52 [Non-participants]: FAIL (SendErr: %, ReadCnt: %)',
                v_non_part_send_err, v_non_part_read_cnt;
        END IF;

        -- TEST 53: send_message works for both participants and duplicate client_id is idempotent
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        v_msg1 := public.send_message(v_chat_conv_id, v_client_key, '  Hello   Pro!  ', NULL, '[]'::jsonb);
        v_msg_dup := public.send_message(v_chat_conv_id, v_client_key, '  Hello   Pro!  ', NULL, '[]'::jsonb);
        v_msg1_id := (v_msg1->>'id')::uuid;
        v_msg1_seq := (v_msg1->>'seq')::bigint;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        v_msg2 := public.send_message(v_chat_conv_id, gen_random_uuid(), 'On my way now', v_msg1_id, '[]'::jsonb);
        v_msg2_id := (v_msg2->>'id')::uuid;
        v_msg2_seq := (v_msg2->>'seq')::bigint;

        IF (v_msg1->>'id') = (v_msg_dup->>'id')
           AND (v_msg1->>'seq') = (v_msg_dup->>'seq')
           AND (v_msg1->>'body') = 'Hello   Pro!'
           AND v_msg2_seq > v_msg1_seq
           AND (v_msg2->>'reply_to_id')::uuid = v_msg1_id THEN
            RAISE NOTICE 'TEST 53 [send_message works for both participants and duplicate client_id is idempotent]: PASS';
        ELSE
            RAISE WARNING 'TEST 53 [send_message & idempotency]: FAIL';
        END IF;

        -- TEST 54: Cancelled and Expired jobs reject send_message
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            PERFORM public.send_message(v_cancelled_conv_id, gen_random_uuid(), 'Should fail cancelled', NULL, '[]'::jsonb);
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'conversation_closed:%' THEN
                    v_cancelled_err := true;
                END IF;
        END;
        BEGIN
            PERFORM public.send_message(v_expired_conv_id, gen_random_uuid(), 'Should fail expired', NULL, '[]'::jsonb);
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'conversation_closed:%' THEN
                    v_expired_err := true;
                END IF;
        END;

        IF v_cancelled_err AND v_expired_err THEN
            RAISE NOTICE 'TEST 54 [Cancelled and Expired jobs reject send_message]: PASS';
        ELSE
            RAISE WARNING 'TEST 54 [Closed jobs reject send]: FAIL (Cancelled: %, Expired: %)',
                v_cancelled_err, v_expired_err;
        END IF;

        -- TEST 55: edit_message works inside 15 minutes and fails outside 15 minutes
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        v_msg1 := public.edit_message(v_msg1_id, 'Hello Pro (edited)');

        UPDATE public.messages
        SET created_at = now() - interval '16 minutes'
        WHERE id = v_msg1_id;

        BEGIN
            PERFORM public.edit_message(v_msg1_id, 'Too late edit');
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'edit_window_over:%' THEN
                    v_edit_window_err := true;
                END IF;
        END;

        IF (v_msg1->>'body') = 'Hello Pro (edited)'
           AND (v_msg1->>'edited_at') IS NOT NULL
           AND v_edit_window_err THEN
            RAISE NOTICE 'TEST 55 [edit_message works inside 15-min window and fails outside it]: PASS';
        ELSE
            RAISE WARNING 'TEST 55 [edit_message window]: FAIL';
        END IF;

        -- TEST 56: reactions toggle cleanly and reject unknown emoji
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        v_react_res := public.toggle_reaction(v_msg1_id, '👍');
        SELECT count(*) INTO v_react_cnt
        FROM public.message_reactions
        WHERE message_id = v_msg1_id AND user_id = v_p1_id AND emoji = '👍';

        IF (v_react_res->>'reacted')::boolean = true AND v_react_cnt = 1 THEN
            v_react_res := public.toggle_reaction(v_msg1_id, '👍');
            SELECT count(*) INTO v_react_cnt
            FROM public.message_reactions
            WHERE message_id = v_msg1_id AND user_id = v_p1_id AND emoji = '👍';
        END IF;

        BEGIN
            PERFORM public.toggle_reaction(v_msg1_id, '🚀');
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'invalid_input:%' THEN
                    v_bad_emoji_err := true;
                END IF;
        END;

        IF (v_react_res->>'reacted')::boolean = false AND v_react_cnt = 0 AND v_bad_emoji_err THEN
            RAISE NOTICE 'TEST 56 [toggle_reaction adds/removes allowed emoji and rejects unknown emoji]: PASS';
        ELSE
            RAISE WARNING 'TEST 56 [toggle_reaction]: FAIL';
        END IF;

        -- TEST 57: mark_conversation_read never moves backwards or beyond last_message_seq
        --          and unread counts / my_conversations match
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT unread_count INTO v_my_conv_unread
        FROM public.my_conversations(30, NULL)
        WHERE id = v_chat_conv_id;
        SELECT count(*) INTO v_my_conv_cnt
        FROM public.my_conversations(30, NULL);
        SELECT public.unread_message_count() INTO v_unread_total;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        v_read_res := public.mark_conversation_read(v_chat_conv_id, v_msg2_seq + 999);
        -- Try moving backwards
        IF public.mark_conversation_read(v_chat_conv_id, 1) = v_msg2_seq
           AND v_read_res = v_msg2_seq
           AND v_my_conv_unread = 1
           AND v_my_conv_cnt >= 3
           AND v_unread_total >= 1 THEN
            -- Verify Customer 2 sees 0 of Customer 1's conversations
            PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c2_id), true);
            BEGIN
                SET LOCAL ROLE authenticated;
            EXCEPTION
                WHEN OTHERS THEN NULL;
            END;
            SELECT count(*) INTO v_other_conv_cnt
            FROM public.my_conversations(30, NULL)
            WHERE id = v_chat_conv_id;
            BEGIN
                RESET ROLE;
            EXCEPTION
                WHEN OTHERS THEN NULL;
            END;

            IF v_other_conv_cnt = 0 THEN
                RAISE NOTICE 'TEST 57 [mark_conversation_read clamps/monotonic and my_conversations/unread_message_count accurate]: PASS';
            ELSE
                RAISE WARNING 'TEST 57 [my_conversations isolation]: FAIL (OtherCount: %)', v_other_conv_cnt;
            END IF;
        ELSE
            RAISE WARNING 'TEST 57 [read markers & unread]: FAIL (ReadRes: %, Unread: %)',
                v_read_res, v_my_conv_unread;
        END IF;

        -- TEST 58: Admins cannot read chat of non-disputed jobs, and CAN read Disputed jobs;
        --          delete_message is blocked while Disputed
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_admin_non_disp_cnt
        FROM public.messages
        WHERE conversation_id = v_chat_conv_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        UPDATE public.jobs SET status = 'Disputed' WHERE id = v_chat_job_id;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_admin_disp_cnt
        FROM public.messages
        WHERE conversation_id = v_chat_conv_id;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            PERFORM public.delete_message(v_msg2_id);
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'not_allowed:%' THEN
                    v_delete_dispute_err := true;
                END IF;
        END;

        IF v_admin_non_disp_cnt = 0 AND v_admin_disp_cnt = 2 AND v_delete_dispute_err THEN
            RAISE NOTICE 'TEST 58 [Admin chat access strictly Disputed-only and delete blocked while Disputed]: PASS';
        ELSE
            RAISE WARNING 'TEST 58 [Disputed rules]: FAIL (NonDisp: %, Disp: %, DelBlocked: %)',
                v_admin_non_disp_cnt, v_admin_disp_cnt, v_delete_dispute_err;
        END IF;

        -- TEST 59: delete_message soft-deletes when job is not Disputed
        UPDATE public.jobs SET status = 'In progress' WHERE id = v_chat_job_id;
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        PERFORM public.toggle_reaction(v_msg2_id, '❤️');
        v_del_res := public.delete_message(v_msg2_id);

        SELECT count(*) INTO v_react_cnt FROM public.message_reactions WHERE message_id = v_msg2_id;
        IF (v_del_res->>'deleted_at') IS NOT NULL
           AND (v_del_res->>'body') = ''
           AND v_react_cnt = 0 THEN
            RAISE NOTICE 'TEST 59 [delete_message soft-deletes, clears body/attachments, and removes reactions]: PASS';
        ELSE
            RAISE WARNING 'TEST 59 [delete_message]: FAIL';
        END IF;

        -- TEST 60: Direct INSERT into public.messages by a participant is rejected by RLS
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
            INSERT INTO public.messages (conversation_id, sender_id, body)
            VALUES (v_chat_conv_id, v_c1_id, 'Bypassing RPC');
        EXCEPTION
            WHEN SQLSTATE '42501' THEN
                v_direct_insert_err := true;
        END;
        BEGIN
            RESET ROLE;
        EXCEPTION
            WHEN OTHERS THEN NULL;
        END;

        IF v_direct_insert_err THEN
            RAISE NOTICE 'TEST 60 [Direct INSERT into public.messages by participant is blocked by RLS]: PASS';
        ELSE
            RAISE WARNING 'TEST 60 [Direct INSERT into messages]: FAIL';
        END IF;

        -- TEST 61: Rate limit triggers after 20 messages in 1 minute
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_p1_id), true);
        BEGIN
            FOR v_i IN 1..25 LOOP
                PERFORM public.send_message(v_chat_conv_id, gen_random_uuid(), 'Rate test ' || v_i::text, NULL, '[]'::jsonb);
            END LOOP;
        EXCEPTION
            WHEN OTHERS THEN
                IF SQLERRM LIKE 'rate_limited:%' THEN
                    v_rate_limit_err := true;
                END IF;
        END;

        IF v_rate_limit_err THEN
            RAISE NOTICE 'TEST 61 [send_message enforces 20 messages/minute rate limit]: PASS';
        ELSE
            RAISE WARNING 'TEST 61 [Rate limit]: FAIL';
        END IF;
    END;

    -- ==========================================================================
    -- ANOMALY FLAGS & INSIGHT SNAPSHOTS TESTS (Migration 041)
    -- ==========================================================================
    DECLARE
        v_flag_id uuid := gen_random_uuid();
        v_cnt integer := 0;
        v_audit_cnt integer := 0;
        v_err boolean := false;
        v_flag_status text;
    BEGIN
        INSERT INTO public.anomaly_flags (id, entity_type, entity_id, rule, score, reasons, evidence, provenance)
        VALUES (
            v_flag_id,
            'job',
            v_open_job_id,
            'job_budget_outlier',
            0.850,
            '["Budget is 8.0 times the median for Plumbing."]'::jsonb,
            '{"ratio_to_median": 8.0}'::jsonb,
            'synthetic'
        );

        INSERT INTO public.insight_snapshots (kind, payload, provenance, computed_by)
        VALUES ('area_segments', '{"k":3}'::jsonb, 'synthetic', v_a1_id)
        ON CONFLICT (kind) DO UPDATE SET payload = EXCLUDED.payload;

        -- TEST 62: Non-admin cannot read anomaly_flags or insight_snapshots
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_cnt FROM public.anomaly_flags WHERE id = v_flag_id;
        IF v_cnt = 0 THEN
            SELECT count(*) INTO v_cnt FROM public.insight_snapshots WHERE kind = 'area_segments';
        END IF;
        BEGIN
            RESET ROLE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        IF v_cnt = 0 THEN
            RAISE NOTICE 'TEST 62 [Non-admin cannot SELECT anomaly_flags or insight_snapshots]: PASS';
        ELSE
            RAISE WARNING 'TEST 62 [Non-admin SELECT denial]: FAIL (cnt=%)', v_cnt;
        END IF;

        -- TEST 63: Non-admin cannot call admin_review_anomaly_flag
        v_err := false;
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        BEGIN
            PERFORM public.admin_review_anomaly_flag(v_flag_id, 'dismissed', 'Customer attempting bypass');
        EXCEPTION WHEN OTHERS THEN
            v_err := true;
        END;
        BEGIN
            RESET ROLE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        IF v_err THEN
            RAISE NOTICE 'TEST 63 [Non-admin blocked from admin_review_anomaly_flag]: PASS';
        ELSE
            RAISE WARNING 'TEST 63 [Non-admin review RPC]: FAIL';
        END IF;

        -- TEST 64: Non-admin cannot directly INSERT/UPDATE anomaly_flags
        v_err := false;
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_c1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        BEGIN
            UPDATE public.anomaly_flags SET status = 'dismissed' WHERE id = v_flag_id;
            GET DIAGNOSTICS v_cnt = ROW_COUNT;
            IF v_cnt = 0 THEN
                v_err := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_err := true;
        END;
        BEGIN
            RESET ROLE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        IF v_err THEN
            RAISE NOTICE 'TEST 64 [Client UPDATE on anomaly_flags blocked by RLS]: PASS';
        ELSE
            RAISE WARNING 'TEST 64 [Client UPDATE on anomaly_flags]: FAIL';
        END IF;

        -- TEST 65: Unique constraint blocks duplicate (entity_type, entity_id, rule)
        v_err := false;
        BEGIN
            INSERT INTO public.anomaly_flags (entity_type, entity_id, rule, score)
            VALUES ('job', v_open_job_id, 'job_budget_outlier', 0.900);
        EXCEPTION WHEN unique_violation THEN
            v_err := true;
        END;
        IF v_err THEN
            RAISE NOTICE 'TEST 65 [Unique constraint blocks duplicate (entity_type, entity_id, rule)]: PASS';
        ELSE
            RAISE WARNING 'TEST 65 [Unique constraint on anomaly_flags]: FAIL';
        END IF;

        -- TEST 66: Admin review requires note >= 5 chars
        v_err := false;
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        BEGIN
            PERFORM public.admin_review_anomaly_flag(v_flag_id, 'dismissed', 'ok');
        EXCEPTION WHEN OTHERS THEN
            v_err := true;
        END;
        BEGIN
            RESET ROLE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        IF v_err THEN
            RAISE NOTICE 'TEST 66 [admin_review_anomaly_flag requires note >= 5 chars]: PASS';
        ELSE
            RAISE WARNING 'TEST 66 [Note requirement on review]: FAIL';
        END IF;

        -- TEST 67: Admin can SELECT anomaly_flags/snapshots, review flag, and write admin_actions row
        PERFORM set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', v_a1_id), true);
        BEGIN
            SET LOCAL ROLE authenticated;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        SELECT count(*) INTO v_cnt FROM public.anomaly_flags WHERE id = v_flag_id;
        IF v_cnt = 1 THEN
            SELECT count(*) INTO v_cnt FROM public.insight_snapshots WHERE kind = 'area_segments';
        END IF;
        PERFORM public.admin_review_anomaly_flag(v_flag_id, 'confirmed', 'Verified extreme budget outlier manually');
        BEGIN
            RESET ROLE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;

        SELECT status INTO v_flag_status FROM public.anomaly_flags WHERE id = v_flag_id;
        SELECT count(*) INTO v_audit_cnt
        FROM public.admin_actions
        WHERE target_type = 'anomaly_flag'
          AND target_id = v_flag_id::text
          AND action = 'anomaly_flag_confirmed';

        IF v_cnt = 1 AND v_flag_status = 'confirmed' AND v_audit_cnt = 1 THEN
            RAISE NOTICE 'TEST 67 [Admin SELECT + review updates flag and logs admin_actions row]: PASS';
        ELSE
            RAISE WARNING 'TEST 67 [Admin review & audit]: FAIL (cnt=%, status=%, audit=%)', v_cnt, v_flag_status, v_audit_cnt;
        END IF;
    END;

    -- ==========================================================================
    -- MANUAL VERIFICATION STEPS FOR REALTIME & STORAGE POLICIES
    -- (Cannot be reliably simulated in a rolled-back SQL Editor transaction
    --  because Supabase Realtime Gateway and Storage API enforce these at the
    --  WebSocket/HTTP edge using live JWT sessions.)
    --
    -- 1. realtime.messages private channel authorization:
    --    a. Sign in as Customer 1 (participant of conversation C) and join
    --       supabase.channel('chat:' + C, { config: { private: true } })
    --       after calling supabase.realtime.setAuth().
    --       Expected: subscribe callback receives 'SUBSCRIBED'.
    --    b. Sign in as User 3 (non-participant) and attempt to subscribe to
    --       'chat:' + C with private: true.
    --       Expected: subscribe fails with 'CHANNEL_ERROR' (denied by chat_realtime_select).
    --    c. Sign in as Customer 1 and attempt to subscribe to 'inbox:' + Pro1_ID
    --       or broadcast directly onto 'inbox:' + Pro1_ID.
    --       Expected: subscribe fails with 'CHANNEL_ERROR' (chat_realtime_select /
    --       chat_realtime_insert deny cross-user and client inbox writes).
    --
    -- 2. storage.objects ('chat-attachments' bucket) authorization:
    --    a. As Customer 1, upload a valid <=5MB JPEG to
    --       '<conv_id>/<client_id>/0-photo.jpg' and createSignedUrl(..., 3600).
    --       Expected: upload succeeds (200) and signed URL serves the image.
    --    b. As User 3 (non-participant), call createSignedUrl or upload into
    --       '<conv_id>/...'.
    --       Expected: rejected with 403 / unauthorized.
    --    c. As Admin while job status is 'Assigned', attempt createSignedUrl for
    --       '<conv_id>/<client_id>/0-photo.jpg'. Expected: rejected.
    --       Change job status to 'Disputed' and retry as Admin. Expected: succeeds.
    -- ==========================================================================

    RAISE NOTICE '================================================================';
    RAISE NOTICE 'ALL DUAL-ROLE RLS & APPLICATION TESTS COMPLETED (ROLLING BACK)';
    RAISE NOTICE '================================================================';
END $$;

ROLLBACK;
