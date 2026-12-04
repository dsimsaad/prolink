-- ==============================================================================
-- Migration: 028_profile_gender.sql
-- Purpose: Store `gender` at the shared public.profiles level so users switching
--          between Hire (Customer) and Work (Professional) never enter it twice.
--          Updates handle_new_user(), submit_professional_application(),
--          update_my_professional_profile(), pro_start_job(), and
--          pro_respond_counter_offer() to persist and enforce valid gender values.
-- Run order: 28 (run after migrations 001 through 027).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Add shared `gender` column on public.profiles
-- ------------------------------------------------------------------------------

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS gender text;

ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS chk_profiles_gender;

ALTER TABLE public.profiles
    ADD CONSTRAINT chk_profiles_gender CHECK (
        gender IS NULL OR gender IN ('male', 'female', 'prefer_not_to_say')
    );

COMMENT ON COLUMN public.profiles.gender IS
    'Shared user gender across Customer (Hire) and Professional (Work) portals: male, female, or prefer_not_to_say.';

-- Backfill from auth.users.raw_user_meta_data where already present
UPDATE public.profiles p
SET gender = LOWER(TRIM(u.raw_user_meta_data->>'gender'))
FROM auth.users u
WHERE u.id = p.id
  AND p.gender IS NULL
  AND LOWER(TRIM(COALESCE(u.raw_user_meta_data->>'gender', ''))) IN ('male', 'female', 'prefer_not_to_say');

-- ------------------------------------------------------------------------------
-- 2. Update handle_new_user() trigger to persist gender from signup metadata
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_full_name text;
    v_email_prefix text;
    v_raw_gender text;
    v_gender text;
BEGIN
    v_email_prefix := NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), '');

    v_full_name := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
        NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
        v_email_prefix,
        'User'
    );

    v_raw_gender := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'gender', '')));
    IF v_raw_gender IN ('male', 'female', 'prefer_not_to_say') THEN
        v_gender := v_raw_gender;
    ELSE
        v_gender := NULL;
    END IF;

    -- All signed-up users are created as baseline 'user' profiles (unified dual-role model).
    INSERT INTO public.profiles (id, role, full_name, gender, created_at, updated_at)
    VALUES (NEW.id, 'user', v_full_name, v_gender, now(), now())
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user() IS
    'Trigger handler on auth.users creating baseline user profiles and storing validated gender from signup metadata.';

-- ------------------------------------------------------------------------------
-- 3. RPC: Atomic validated update for shared profile gender
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_my_gender(
    p_gender text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := (SELECT auth.uid());
    v_clean_gender text;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Caller must be authenticated to update gender.'
            USING ERRCODE = '42501';
    END IF;

    v_clean_gender := LOWER(TRIM(COALESCE(p_gender, '')));
    IF v_clean_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
        RAISE EXCEPTION 'Invalid gender: Gender must be male, female, or prefer_not_to_say.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.profiles
    SET gender = v_clean_gender,
        updated_at = now()
    WHERE id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found: No profile exists for the authenticated user.'
            USING ERRCODE = 'P0002';
    END IF;

    RETURN v_clean_gender;
END;
$$;

COMMENT ON FUNCTION public.update_my_gender(text) IS
    'Validates and updates the authenticated user''s shared gender on public.profiles.';

REVOKE ALL ON FUNCTION public.update_my_gender(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_my_gender(text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 4. Update submit_professional_application() to require & persist gender
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.submit_professional_application(
    text, text, text, text, text, text, int, bigint[], text[], bigint[], text, text
);

CREATE OR REPLACE FUNCTION public.submit_professional_application(
    p_full_name text,
    p_father_name text,
    p_cnic text,
    p_phone text,
    p_residential_address text,
    p_bio text,
    p_years int,
    p_category_ids bigint[],
    p_skill_tags text[],
    p_area_ids bigint[],
    p_notification_preference text,
    p_availability text DEFAULT 'available',
    p_gender text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_clean_full_name text;
    v_clean_father_name text;
    v_clean_gender text;
    v_clean_cnic text;
    v_clean_phone text;
    v_clean_address text;
    v_clean_bio text;
    v_clean_pref text;
    v_clean_availability text;
    v_clean_skills text[];
    v_num_categories int;
    v_valid_categories int;
    v_num_areas int;
    v_valid_areas int;
    v_existing_status text;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Unauthorized: Caller must be authenticated to apply as a professional.'
            USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_user_id) THEN
        RAISE EXCEPTION 'Profile not found: No profile exists for the authenticated user.'
            USING ERRCODE = 'P0002';
    END IF;

    v_clean_full_name := TRIM(COALESCE(p_full_name, ''));
    IF length(v_clean_full_name) < 3 OR length(v_clean_full_name) > 120 THEN
        RAISE EXCEPTION 'Invalid full name: Full name must be between 3 and 120 characters.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_father_name := TRIM(COALESCE(p_father_name, ''));
    IF length(v_clean_father_name) < 3 OR length(v_clean_father_name) > 120 THEN
        RAISE EXCEPTION 'Invalid father name: Father''s name must be between 3 and 120 characters.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_gender := LOWER(TRIM(COALESCE(p_gender, '')));
    IF v_clean_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
        RAISE EXCEPTION 'Invalid gender: Gender is required and must be male, female, or prefer_not_to_say.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_cnic := TRIM(COALESCE(p_cnic, ''));
    IF v_clean_cnic !~ '^[0-9]{5}-[0-9]{7}-[0-9]{1}$' THEN
        RAISE EXCEPTION 'Invalid CNIC: CNIC number must follow the format XXXXX-XXXXXXX-X.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_phone := TRIM(COALESCE(p_phone, ''));
    IF v_clean_phone !~ '^0[0-9]{10}$' THEN
        RAISE EXCEPTION 'Invalid phone number: Phone number must start with 0 and contain exactly 11 digits.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_address := TRIM(COALESCE(p_residential_address, ''));
    IF length(v_clean_address) < 10 OR length(v_clean_address) > 500 THEN
        RAISE EXCEPTION 'Invalid residential address: Address must be between 10 and 500 characters.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_bio := TRIM(COALESCE(p_bio, ''));
    IF length(v_clean_bio) < 30 OR length(v_clean_bio) > 1000 THEN
        RAISE EXCEPTION 'Invalid bio: Bio must be between 30 and 1000 characters (provided length: %).', length(v_clean_bio)
            USING ERRCODE = '22023';
    END IF;

    IF p_years IS NULL OR p_years < 0 OR p_years > 60 THEN
        RAISE EXCEPTION 'Invalid experience: Years of experience must be between 0 and 60.'
            USING ERRCODE = '22023';
    END IF;

    v_num_categories := COALESCE(cardinality(p_category_ids), 0);
    IF v_num_categories < 1 OR v_num_categories > 5 THEN
        RAISE EXCEPTION 'Invalid categories: Please select between 1 and 5 service categories.'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(DISTINCT id) INTO v_valid_categories
    FROM public.categories
    WHERE id = ANY(p_category_ids)
      AND is_active = true;

    IF v_valid_categories <> v_num_categories THEN
        RAISE EXCEPTION 'Invalid categories: One or more selected categories do not exist, are inactive, or contain duplicates.'
            USING ERRCODE = '22023';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT TRIM(s)), '{}')
    INTO v_clean_skills
    FROM unnest(COALESCE(p_skill_tags, '{}')) AS s
    WHERE length(TRIM(s)) > 0;

    IF COALESCE(cardinality(v_clean_skills), 0) < 1 OR COALESCE(cardinality(v_clean_skills), 0) > 25 THEN
        RAISE EXCEPTION 'Invalid skills: Please provide between 1 and 25 skills or services offered.'
            USING ERRCODE = '22023';
    END IF;

    v_num_areas := COALESCE(cardinality(p_area_ids), 0);
    IF v_num_areas < 1 OR v_num_areas > 12 THEN
        RAISE EXCEPTION 'Invalid service areas: Please select between 1 and 12 coverage areas.'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(DISTINCT id) INTO v_valid_areas
    FROM public.areas
    WHERE id = ANY(p_area_ids);

    IF v_valid_areas <> v_num_areas THEN
        RAISE EXCEPTION 'Invalid service areas: One or more selected areas do not exist or contain duplicates.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_pref := LOWER(TRIM(COALESCE(p_notification_preference, '')));
    IF v_clean_pref NOT IN ('matching_only', 'all_jobs') THEN
        RAISE EXCEPTION 'Invalid notification preference: Must be matching_only or all_jobs.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_availability := LOWER(TRIM(COALESCE(p_availability, 'available')));
    IF v_clean_availability NOT IN ('available', 'busy', 'offline') THEN
        v_clean_availability := 'available';
    END IF;

    SELECT status INTO v_existing_status
    FROM public.professional_profiles
    WHERE profile_id = v_user_id;

    IF NOT FOUND THEN
        INSERT INTO public.professional_profiles (
            profile_id,
            father_name,
            cnic,
            residential_address,
            bio,
            years_experience,
            availability,
            notification_preference,
            status,
            verified,
            applied_at,
            updated_at
        ) VALUES (
            v_user_id,
            v_clean_father_name,
            v_clean_cnic,
            v_clean_address,
            v_clean_bio,
            p_years,
            v_clean_availability,
            v_clean_pref,
            'pending',
            false,
            now(),
            now()
        );
    ELSIF v_existing_status = 'rejected' THEN
        UPDATE public.professional_profiles
        SET father_name = v_clean_father_name,
            cnic = v_clean_cnic,
            residential_address = v_clean_address,
            bio = v_clean_bio,
            years_experience = p_years,
            availability = v_clean_availability,
            notification_preference = v_clean_pref,
            status = 'pending',
            verified = false,
            applied_at = now(),
            reviewed_at = NULL,
            reviewed_by = NULL,
            review_note = NULL,
            updated_at = now()
        WHERE profile_id = v_user_id;
    ELSE
        RAISE EXCEPTION 'Cannot apply: You already have an active professional profile with status ''%''.', v_existing_status
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.profiles
    SET full_name = v_clean_full_name,
        gender = v_clean_gender,
        area_id = COALESCE(area_id, p_area_ids[1]),
        updated_at = now()
    WHERE id = v_user_id;

    DELETE FROM public.professional_skills
    WHERE professional_id = v_user_id;

    INSERT INTO public.professional_skills (professional_id, category_id, skill_tags)
    SELECT DISTINCT v_user_id, unnest(p_category_ids), v_clean_skills;

    DELETE FROM public.professional_areas
    WHERE professional_id = v_user_id;

    INSERT INTO public.professional_areas (professional_id, area_id)
    SELECT DISTINCT v_user_id, unnest(p_area_ids);

    INSERT INTO public.contact_details (profile_id, phone)
    VALUES (v_user_id, v_clean_phone)
    ON CONFLICT (profile_id) DO UPDATE
    SET phone = EXCLUDED.phone;
END;
$$;

COMMENT ON FUNCTION public.submit_professional_application(text, text, text, text, text, text, int, bigint[], text[], bigint[], text, text, text) IS
    'Atomic RPC for multi-step professional registration and application submission requiring valid gender.';

REVOKE ALL ON FUNCTION public.submit_professional_application(text, text, text, text, text, text, int, bigint[], text[], bigint[], text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_professional_application(text, text, text, text, text, text, int, bigint[], text[], bigint[], text, text, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 5. Update update_my_professional_profile() to require & persist gender
-- ------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.update_my_professional_profile(
    text, int, text, bigint[], bigint[], text
);

CREATE OR REPLACE FUNCTION public.update_my_professional_profile(
    p_bio text,
    p_years int,
    p_availability text,
    p_category_ids bigint[],
    p_area_ids bigint[],
    p_phone text,
    p_gender text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_clean_bio text;
    v_clean_availability text;
    v_clean_phone text;
    v_clean_gender text;
    v_digits text;
    v_num_categories int;
    v_valid_categories int;
    v_num_areas int;
    v_valid_areas int;
    v_existing_tags text[];
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL OR NOT public.is_approved_professional(v_user_id) THEN
        RAISE EXCEPTION 'Unauthorized: Only approved professionals can update their professional profile.'
            USING ERRCODE = '42501';
    END IF;

    v_clean_gender := LOWER(TRIM(COALESCE(p_gender, '')));
    IF v_clean_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
        RAISE EXCEPTION 'Invalid gender: Gender is required and must be male, female, or prefer_not_to_say.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_bio := TRIM(COALESCE(p_bio, ''));
    IF length(v_clean_bio) < 30 OR length(v_clean_bio) > 1000 THEN
        RAISE EXCEPTION 'Invalid bio: Bio must be between 30 and 1000 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF p_years IS NULL OR p_years < 0 OR p_years > 60 THEN
        RAISE EXCEPTION 'Invalid experience: Years of experience must be between 0 and 60.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_availability := LOWER(TRIM(COALESCE(p_availability, '')));
    IF v_clean_availability NOT IN ('available', 'busy', 'offline') THEN
        RAISE EXCEPTION 'Invalid availability: Must be available, busy, or offline.'
            USING ERRCODE = '22023';
    END IF;

    v_num_categories := COALESCE(cardinality(p_category_ids), 0);
    IF v_num_categories < 1 OR v_num_categories > 5 THEN
        RAISE EXCEPTION 'Invalid categories: Please select between 1 and 5 active categories.'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(DISTINCT id) INTO v_valid_categories
    FROM public.categories
    WHERE id = ANY(p_category_ids)
      AND is_active = true;

    IF v_valid_categories <> v_num_categories THEN
        RAISE EXCEPTION 'Invalid categories: One or more categories do not exist, are inactive, or contain duplicates.'
            USING ERRCODE = '22023';
    END IF;

    v_num_areas := COALESCE(cardinality(p_area_ids), 0);
    IF v_num_areas < 1 OR v_num_areas > 12 THEN
        RAISE EXCEPTION 'Invalid areas: Please select between 1 and 12 service areas.'
            USING ERRCODE = '22023';
    END IF;

    SELECT count(DISTINCT id) INTO v_valid_areas
    FROM public.areas
    WHERE id = ANY(p_area_ids);

    IF v_valid_areas <> v_num_areas THEN
        RAISE EXCEPTION 'Invalid areas: One or more selected areas do not exist or contain duplicates.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_phone := TRIM(COALESCE(p_phone, ''));
    IF length(v_clean_phone) > 0 THEN
        v_digits := regexp_replace(v_clean_phone, '[^0-9]', '', 'g');
        IF v_digits ~ '^00923[0-9]{9}$' THEN
            v_digits := '0' || substring(v_digits FROM 5);
        ELSIF v_digits ~ '^923[0-9]{9}$' THEN
            v_digits := '0' || substring(v_digits FROM 3);
        ELSIF v_digits ~ '^3[0-9]{9}$' THEN
            v_digits := '0' || v_digits;
        END IF;

        IF v_digits ~ '^03[0-57][0-9]{8}$' THEN
            v_clean_phone := v_digits;
        ELSIF v_clean_phone !~ '^\+?[0-9]{10,15}$' THEN
            RAISE EXCEPTION 'Invalid phone number: Must be a valid Pakistani mobile number (03XXXXXXXXX).'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    SELECT COALESCE(array_agg(DISTINCT t), '{}')
    INTO v_existing_tags
    FROM public.professional_skills ps,
         LATERAL unnest(ps.skill_tags) AS t
    WHERE ps.professional_id = v_user_id;

    UPDATE public.profiles
    SET gender = v_clean_gender,
        updated_at = now()
    WHERE id = v_user_id;

    UPDATE public.professional_profiles
    SET bio = v_clean_bio,
        years_experience = p_years,
        availability = v_clean_availability,
        updated_at = now()
    WHERE profile_id = v_user_id;

    DELETE FROM public.professional_skills
    WHERE professional_id = v_user_id;

    INSERT INTO public.professional_skills (professional_id, category_id, skill_tags)
    SELECT DISTINCT v_user_id, unnest(p_category_ids), COALESCE(v_existing_tags, '{}');

    DELETE FROM public.professional_areas
    WHERE professional_id = v_user_id;

    INSERT INTO public.professional_areas (professional_id, area_id)
    SELECT DISTINCT v_user_id, unnest(p_area_ids);

    IF length(v_clean_phone) > 0 THEN
        INSERT INTO public.contact_details (profile_id, phone)
        VALUES (v_user_id, v_clean_phone)
        ON CONFLICT (profile_id) DO UPDATE
        SET phone = EXCLUDED.phone;
    END IF;
END;
$$;

COMMENT ON FUNCTION public.update_my_professional_profile(text, int, text, bigint[], bigint[], text, text) IS
    'Atomic profile update for approved professionals requiring valid gender and syncing to public.profiles.';

REVOKE ALL ON FUNCTION public.update_my_professional_profile(text, int, text, bigint[], bigint[], text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_my_professional_profile(text, int, text, bigint[], bigint[], text, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 6. Enforce completed gender in pro_start_job() and pro_respond_counter_offer()
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.pro_start_job(
    p_job_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_gender text;
    v_now timestamptz := now();
    v_work_started_at timestamptz;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended, p.gender INTO v_suspended, v_gender
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) OR NOT public.is_approved_professional(v_uid) THEN
        RAISE EXCEPTION 'not_approved' USING ERRCODE = 'P0001';
    END IF;

    IF v_gender IS NULL OR v_gender NOT IN ('male', 'female', 'prefer_not_to_say') THEN
        RAISE EXCEPTION 'gender_required: Please select your gender in your profile before starting work.'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = p_job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.assigned_professional_id IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_found: job not found or not assigned to you' USING ERRCODE = 'P0001';
    END IF;

    IF v_job.status <> 'Assigned' THEN
        RAISE EXCEPTION 'invalid_transition: Cannot start work on a job in status ''%''.', v_job.status USING ERRCODE = 'P0001';
    END IF;

    v_work_started_at := COALESCE(v_job.work_started_at, v_now);

    UPDATE public.jobs
    SET status = 'In progress',
        work_started_at = v_work_started_at,
        updated_at = v_now
    WHERE id = v_job.id;

    INSERT INTO public.job_events (job_id, from_status, to_status, actor_id, note, at)
    VALUES (
        v_job.id,
        'Assigned',
        'In progress',
        v_uid,
        'Professional started work',
        v_now
    );

    INSERT INTO public.notifications (user_id, type, payload, created_at)
    VALUES (
        v_job.customer_id,
        'job_started',
        jsonb_build_object(
            'job_id', v_job.id,
            'title', v_job.title,
            'status', 'In progress'
        ),
        v_now
    );

    RETURN jsonb_build_object(
        'id', v_job.id,
        'previous_status', v_job.status,
        'status', 'In progress',
        'work_started_at', v_work_started_at,
        'updated_at', v_now
    );
END;
$$;

REVOKE ALL ON FUNCTION public.pro_start_job(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_start_job(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pro_respond_counter_offer(
    p_offer_id uuid,
    p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_offer public.offers%ROWTYPE;
    v_job public.jobs%ROWTYPE;
    v_suspended boolean := false;
    v_gender text;
    v_now timestamptz := now();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.is_suspended, p.gender INTO v_suspended, v_gender
    FROM public.profiles p
    WHERE p.id = v_uid;

    IF COALESCE(v_suspended, false) OR NOT public.is_approved_professional(v_uid) THEN
        RAISE EXCEPTION 'not_approved' USING ERRCODE = 'P0001';
    END IF;

    IF p_accept AND (v_gender IS NULL OR v_gender NOT IN ('male', 'female', 'prefer_not_to_say')) THEN
        RAISE EXCEPTION 'gender_required: Please select your gender in your profile before accepting work.'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_offer
    FROM public.offers o
    WHERE o.id = p_offer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'offer_not_found' USING ERRCODE = 'P0001';
    END IF;

    IF v_offer.professional_id <> v_uid THEN
        RAISE EXCEPTION 'not_allowed' USING ERRCODE = 'P0001';
    END IF;

    IF v_offer.status <> 'pending'
       OR v_offer.counter_status IS DISTINCT FROM 'pending'
       OR v_offer.counter_price IS NULL THEN
        RAISE EXCEPTION 'no_pending_counter_offer' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_job
    FROM public.jobs j
    WHERE j.id = v_offer.job_id
    FOR UPDATE;

    IF NOT FOUND OR v_job.status NOT IN ('Open', 'Offers received') THEN
        RAISE EXCEPTION 'job_closed' USING ERRCODE = 'P0001';
    END IF;

    IF p_accept THEN
        UPDATE public.offers
        SET price = v_offer.counter_price,
            inspection_fee = COALESCE(v_offer.counter_inspection_fee, inspection_fee),
            counter_status = 'accepted',
            status = 'accepted',
            updated_at = v_now
        WHERE id = v_offer.id
        RETURNING * INTO v_offer;

        UPDATE public.offers
        SET status = 'rejected',
            updated_at = v_now
        WHERE job_id = v_job.id
          AND id <> v_offer.id
          AND status = 'pending';

        UPDATE public.jobs
        SET status = 'Assigned',
            assigned_professional_id = v_uid,
            updated_at = v_now
        WHERE id = v_job.id;

        INSERT INTO public.job_events (job_id, actor_id, from_status, to_status, note)
        VALUES (
            v_job.id,
            v_uid,
            v_job.status,
            'Assigned',
            'Professional accepted customer counter offer'
        );

        INSERT INTO public.conversations (job_id, customer_id, professional_id)
        VALUES (v_job.id, v_job.customer_id, v_uid)
        ON CONFLICT (job_id) DO NOTHING;

        INSERT INTO public.notifications (user_id, type, payload)
        VALUES (
            v_job.customer_id,
            'counter_offer_accepted',
            jsonb_build_object(
                'job_id', v_job.id,
                'offer_id', v_offer.id,
                'job_title', v_job.title,
                'agreed_price', v_offer.price
            )
        );

        RETURN jsonb_build_object(
            'accepted', true,
            'job_id', v_job.id,
            'offer_id', v_offer.id,
            'agreed_price', v_offer.price
        );
    ELSE
        UPDATE public.offers
        SET counter_status = 'declined',
            updated_at = v_now
        WHERE id = v_offer.id;

        INSERT INTO public.notifications (user_id, type, payload)
        VALUES (
            v_job.customer_id,
            'counter_offer_declined',
            jsonb_build_object(
                'job_id', v_job.id,
                'offer_id', v_offer.id,
                'job_title', v_job.title,
                'counter_price', v_offer.counter_price
            )
        );

        RETURN jsonb_build_object(
            'accepted', false,
            'job_id', v_job.id,
            'offer_id', v_offer.id
        );
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.pro_respond_counter_offer(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pro_respond_counter_offer(uuid, boolean) TO authenticated;
