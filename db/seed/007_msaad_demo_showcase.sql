-- DEMO SHOWCASE DATA FOR: msaad.profile@gmail.com
-- Purpose: Populates 16 realistic Lahore jobs across the last 8 months
--          (12 Completed jobs with 9 customer reviews, 1 In progress, 1 Assigned,
--          and 2 Open jobs with pending offers), plus offers, job_events, and conversations
--          so Overview, Performance, Reviews, Offers, Jobs, and Activity charts look rich
--          and realistic for live demos.
-- How to run: Paste this entire script into the Supabase Dashboard -> SQL Editor and click Run.
-- Safe to re-run: Idempotent (clears only its own e7* UUID rows before inserting).
-- Removal: Run db/seed/994_remove_msaad_demo_showcase.sql anytime to remove all seeded rows.

BEGIN;

DO $$
DECLARE
    v_pro_email text := 'msaad.profile@gmail.com';
    v_pro_id uuid;
    v_cust_ids uuid[];
    v_cat_ids bigint[];
    v_area_ids bigint[];

    v_c1 uuid;
    v_c2 uuid;
    v_c3 uuid;
    v_c4 uuid;

    v_cat1 bigint;
    v_cat2 bigint;
    v_cat3 bigint;

    v_area1 bigint;
    v_area2 bigint;
    v_area3 bigint;

    -- 16 showcase jobs (e7100000-0000-4000-8000-000000000001..0016)
    v_jobs uuid[] := ARRAY[
        'e7100000-0000-4000-8000-000000000001'::uuid,
        'e7100000-0000-4000-8000-000000000002'::uuid,
        'e7100000-0000-4000-8000-000000000003'::uuid,
        'e7100000-0000-4000-8000-000000000004'::uuid,
        'e7100000-0000-4000-8000-000000000005'::uuid,
        'e7100000-0000-4000-8000-000000000006'::uuid,
        'e7100000-0000-4000-8000-000000000007'::uuid,
        'e7100000-0000-4000-8000-000000000008'::uuid,
        'e7100000-0000-4000-8000-000000000009'::uuid,
        'e7100000-0000-4000-8000-000000000010'::uuid,
        'e7100000-0000-4000-8000-000000000011'::uuid,
        'e7100000-0000-4000-8000-000000000012'::uuid,
        'e7100000-0000-4000-8000-000000000013'::uuid,
        'e7100000-0000-4000-8000-000000000014'::uuid,
        'e7100000-0000-4000-8000-000000000015'::uuid,
        'e7100000-0000-4000-8000-000000000016'::uuid
    ];

    v_titles text[] := ARRAY[
        'Full kitchen sink & mixer tap replacement in DHA Phase 5',
        'Split AC deep service and gas pressure top-up in Gulberg III',
        'Main DB breaker replacement and UPS changeover wiring',
        'Master bathroom concealed flush cistern repair',
        '1.5-ton inverter AC indoor coil cleaning & drain flush',
        'Overhead water tank automatic float switch installation',
        'Lounge LED ceiling panel and dimmer switch setup',
        'Kitchen and two bathrooms deep leak inspection & resealing',
        'Domestic water pump mechanical seal & pressure switch fix',
        'Two-unit split AC seasonal maintenance in Model Town',
        'Complete apartment electrical load balancing & earthing check',
        'Bathroom vanity basin & shower mixer installation in Johar Town',
        'Emergency kitchen drain line unclogging and trap upgrade',
        'Bedroom inverter AC installation with copper piping',
        'UPS battery wiring upgrade and dedicated kitchen socket line',
        'Rooftop water motor pressure testing and valve replacement'
    ];

    v_descs text[] := ARRAY[
        'Replaced leaking kitchen mixer and installed heavy-duty braided supply lines with zero seepage.',
        'Serviced 1.5-ton inverter unit, cleaned condenser coils, checked R410A pressure, and verified cooling.',
        'Replaced tripping 32A main breaker, tightened neutral busbar, and configured automatic UPS changeover.',
        'Repaired concealed flush mechanism through access plate without disturbing bathroom tiles.',
        'Deep chemical wash of indoor evaporator coil and cleared blocked condensation drain pipe.',
        'Installed dual-sensor automatic water level controller with manual bypass switch.',
        'Fitted 8 warm-white LED panels and replaced faulty lounge fan dimmers cleanly.',
        'Inspected pressure lines, replaced worn angle valves, and re-grouted wet joints.',
        'Replaced leaking pump shaft seal and calibrated automatic pressure cutoff switch.',
        'Serviced two split AC units ahead of peak temperatures; checked capacitors and airflow.',
        'Balanced heavy appliance circuits across phases and verified earthing rod continuity.',
        'Installed new ceramic vanity basin, bottle trap, and concealed shower mixer with leak test.',
        'Clearing slow kitchen floor trap and replacing worn PVC elbow joints.',
        'Wall-mounting new 1.5-ton inverter AC with 10ft copper line and outdoor bracket.',
        'Need dedicated 4mm socket line for microwave and neat trunking from UPS board.',
        'Gate valve near rooftop tank drips continuously and needs brass replacement.'
    ];

    -- Days ago for each job (spread across the last ~7.5 months for realistic monthly trends)
    v_days_ago int[] := ARRAY[
        215, 192, 168, 145, 126, 108, 88, 69, 51, 34, 19, 7,
        2, 1, 1, 0
    ];

    -- Accepted / quoted PKR prices for each job
    v_prices int[] := ARRAY[
        4800, 6500, 7200, 5400, 8200, 4200, 6800, 9500, 5600, 11500, 14800, 9900,
        4500, 12500, 6200, 3800
    ];

    -- Review ratings (for first 9 completed jobs; jobs 10-12 completed without review)
    v_ratings int[] := ARRAY[5, 5, 5, 4, 5, 5, 5, 5, 5];

    v_review_comments text[] := ARRAY[
        'Arrived right on time in DHA, finished cleanly, and double-checked every joint for leaks. Highly recommended!',
        'Very professional service. Cooling improved immediately and he explained the maintenance clearly.',
        'Neat wiring work with proper insulation and labeling on the distribution board. Great attention to safety.',
        'Solved the concealed cistern issue without breaking any tiles. Fair pricing and polite behavior.',
        'Quick diagnosis and spotless cleanup afterward. Will definitely book again for seasonal servicing.',
        'Installed the automatic controller neatly and tested both tanks before leaving. Solid workmanship.',
        'Punctual, transparent quote, and very tidy finish on all fixtures. Best experience on ProLink so far.',
        'Thorough inspection and fixed a hidden leak two earlier technicians missed. Worth every rupee.',
        'Excellent communication, genuine parts used, and completed ahead of the estimated time.'
    ];

    i int;
    v_cust uuid;
    v_cat bigint;
    v_area bigint;
    v_created timestamptz;
    v_completed timestamptz;
    v_status text;
    v_offer_status text;
    v_event_idx int := 0;
BEGIN
    -- 1. Resolve professional ID for msaad.profile@gmail.com
    SELECT u.id INTO v_pro_id
    FROM auth.users AS u
    WHERE lower(u.email) = lower(trim(v_pro_email))
    LIMIT 1;

    IF v_pro_id IS NULL THEN
        RAISE EXCEPTION 'Professional account "%" not found in auth.users.', v_pro_email;
    END IF;

    -- 2. Find up to 4 existing customer profiles distinct from this professional
    SELECT array_agg(id ORDER BY created_at ASC)
    INTO v_cust_ids
    FROM (
        SELECT p.id, p.created_at
        FROM public.profiles p
        WHERE p.id <> v_pro_id
        ORDER BY p.created_at ASC
        LIMIT 4
    ) sub;

    IF COALESCE(cardinality(v_cust_ids), 0) = 0 THEN
        RAISE EXCEPTION 'At least one other user profile is needed to act as a customer for demo jobs.';
    END IF;

    v_c1 := v_cust_ids[1];
    v_c2 := v_cust_ids[(1 % cardinality(v_cust_ids)) + 1];
    v_c3 := v_cust_ids[(2 % cardinality(v_cust_ids)) + 1];
    v_c4 := v_cust_ids[(3 % cardinality(v_cust_ids)) + 1];

    -- 3. Resolve professional's categories (fallback to active categories)
    SELECT array_agg(category_id ORDER BY category_id)
    INTO v_cat_ids
    FROM public.professional_skills
    WHERE professional_id = v_pro_id;

    IF COALESCE(cardinality(v_cat_ids), 0) = 0 THEN
        SELECT array_agg(id ORDER BY id) INTO v_cat_ids FROM public.categories WHERE is_active = true;
    END IF;

    -- 4. Resolve professional's areas (fallback to Lahore areas)
    SELECT array_agg(area_id ORDER BY area_id)
    INTO v_area_ids
    FROM public.professional_areas
    WHERE professional_id = v_pro_id;

    IF COALESCE(cardinality(v_area_ids), 0) = 0 THEN
        SELECT array_agg(id ORDER BY id) INTO v_area_ids FROM public.areas;
    END IF;

    v_cat1 := v_cat_ids[1];
    v_cat2 := v_cat_ids[(1 % cardinality(v_cat_ids)) + 1];
    v_cat3 := v_cat_ids[(2 % cardinality(v_cat_ids)) + 1];

    v_area1 := v_area_ids[1];
    v_area2 := v_area_ids[(1 % cardinality(v_area_ids)) + 1];
    v_area3 := v_area_ids[(2 % cardinality(v_area_ids)) + 1];

    -- 5. Clean up any previous rows created by this showcase script
    DELETE FROM public.reviews       WHERE id::text LIKE 'e7500000-0000-4000-8000-%';
    DELETE FROM public.conversations WHERE id::text LIKE 'e7400000-0000-4000-8000-%';
    DELETE FROM public.offers        WHERE id::text LIKE 'e7300000-0000-4000-8000-%';
    DELETE FROM public.job_events    WHERE id::text LIKE 'e7200000-0000-4000-8000-%';
    DELETE FROM public.jobs          WHERE id::text LIKE 'e7100000-0000-4000-8000-%';

    -- 6. Insert all 16 jobs, offers, events, conversations, and 9 reviews
    FOR i IN 1..16 LOOP
        v_cust := (ARRAY[v_c1, v_c2, v_c3, v_c4])[((i - 1) % 4) + 1];
        v_cat  := (ARRAY[v_cat1, v_cat2, v_cat3])[((i - 1) % 3) + 1];
        v_area := (ARRAY[v_area1, v_area2, v_area3])[((i - 1) % 3) + 1];

        v_created   := now() - make_interval(days => v_days_ago[i]);
        v_completed := v_created + interval '1 day';

        IF i <= 12 THEN
            v_status       := 'Completed';
            v_offer_status := 'accepted';
        ELSIF i = 13 THEN
            v_status       := 'In progress';
            v_offer_status := 'accepted';
        ELSIF i = 14 THEN
            v_status       := 'Assigned';
            v_offer_status := 'accepted';
        ELSE
            v_status       := 'Offers received';
            v_offer_status := 'pending';
        END IF;

        INSERT INTO public.jobs (
            id, customer_id, title, description, category_id, area_id,
            budget_min, budget_max, urgency, status, assigned_professional_id,
            work_started_at, professional_marked_done_at, expires_at, created_at, updated_at
        ) VALUES (
            v_jobs[i],
            v_cust,
            v_titles[i],
            v_descs[i],
            v_cat,
            v_area,
            GREATEST(1500, v_prices[i] - 1200),
            v_prices[i] + 1800,
            CASE WHEN i IN (3, 9, 13, 16) THEN 'urgent' ELSE 'normal' END,
            v_status,
            CASE WHEN i <= 14 THEN v_pro_id ELSE NULL END,
            CASE WHEN i <= 13 THEN v_created + interval '6 hours' ELSE NULL END,
            CASE WHEN i <= 12 THEN v_created + interval '18 hours' ELSE NULL END,
            CASE WHEN i <= 12 THEN v_created + interval '7 days' ELSE now() + interval '5 days' END,
            v_created,
            CASE WHEN i <= 12 THEN v_completed ELSE now() - interval '2 hours' END
        );

        -- Offer from msaad.profile@gmail.com
        INSERT INTO public.offers (
            id, job_id, professional_id, price, inspection_fee, eta_minutes,
            message, status, created_at, updated_at
        ) VALUES (
            ('e7300000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
            v_jobs[i],
            v_pro_id,
            v_prices[i],
            CASE WHEN i % 3 = 0 THEN 300 ELSE 0 END,
            30 + ((i % 4) * 10),
            'Experienced Lahore technician ready with tools and genuine parts. Clean finish guaranteed.',
            v_offer_status,
            v_created + interval '1 hour',
            v_created + interval '2 hours'
        );

        -- Job lifecycle events
        v_event_idx := v_event_idx + 1;
        INSERT INTO public.job_events (id, job_id, from_status, to_status, actor_id, note, at)
        VALUES (
            ('e7200000-0000-4000-8000-' || lpad(v_event_idx::text, 12, '0'))::uuid,
            v_jobs[i], NULL, 'Open', v_cust, 'Job published', v_created
        );

        IF i <= 14 THEN
            v_event_idx := v_event_idx + 1;
            INSERT INTO public.job_events (id, job_id, from_status, to_status, actor_id, note, at)
            VALUES (
                ('e7200000-0000-4000-8000-' || lpad(v_event_idx::text, 12, '0'))::uuid,
                v_jobs[i], 'Open', 'Assigned', v_cust, 'Offer accepted by customer', v_created + interval '3 hours'
            );

            INSERT INTO public.conversations (id, job_id, customer_id, professional_id, created_at)
            VALUES (
                ('e7400000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
                v_jobs[i], v_cust, v_pro_id, v_created + interval '3 hours'
            )
            ON CONFLICT (job_id) DO NOTHING;
        END IF;

        IF i <= 13 THEN
            v_event_idx := v_event_idx + 1;
            INSERT INTO public.job_events (id, job_id, from_status, to_status, actor_id, note, at)
            VALUES (
                ('e7200000-0000-4000-8000-' || lpad(v_event_idx::text, 12, '0'))::uuid,
                v_jobs[i], 'Assigned', 'In progress', v_pro_id, 'Professional started work', v_created + interval '6 hours'
            );
        END IF;

        IF i <= 12 THEN
            v_event_idx := v_event_idx + 1;
            INSERT INTO public.job_events (id, job_id, from_status, to_status, actor_id, note, at)
            VALUES (
                ('e7200000-0000-4000-8000-' || lpad(v_event_idx::text, 12, '0'))::uuid,
                v_jobs[i], 'In progress', 'Completed', v_cust, 'Customer confirmed job completion', v_completed
            );
        END IF;

        -- Reviews on the first 9 completed jobs (triggers rating recalculation)
        IF i <= 9 THEN
            INSERT INTO public.reviews (id, job_id, reviewer_id, professional_id, rating, comment, created_at)
            VALUES (
                ('e7500000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
                v_jobs[i],
                v_cust,
                v_pro_id,
                v_ratings[i],
                v_review_comments[i],
                v_completed + interval '4 hours'
            );
        END IF;
    END LOOP;

    -- 7. Ensure XP / Level reflects the completed jobs & positive reviews cleanly
    UPDATE public.professional_profiles
    SET
        xp = GREATEST(COALESCE(xp, 0), 740),
        level = GREATEST(COALESCE(level, 1), 4)
    WHERE profile_id = v_pro_id;

    RAISE NOTICE 'Seeded 16 showcase jobs (12 Completed, 1 In progress, 1 Assigned, 2 Pending offers) and 9 reviews for % (%).', v_pro_email, v_pro_id;
END $$;

COMMIT;
