-- ==============================================================================
-- DEVELOPMENT ONLY: IN-APP CHAT DEMO DATA
-- Purpose: Populates ~40 realistic chat messages across 3 existing Assigned or
--          In progress job conversations, including a reply, emoji reactions,
--          an edited message, a soft-deleted message, an image-only message
--          (metadata only, no uploaded file), and unread messages for both the
--          test customer and test professional accounts.
-- Prerequisites:
--   1. Migrations 001 through 022 applied.
--   2. Existing Assigned / In progress demo jobs (e.g. from 002, 003, 004).
--   3. Edit v_customer_email and v_pro_email below to match existing accounts
--      in auth.users.
-- Removal: Run db/seed/996_remove_chat_demo_data.sql to remove only the records
--          inserted by this script.
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING
-- ==============================================================================

BEGIN;

DO $$
DECLARE
    -- Edit these two variables to match your existing test accounts in auth.users:
    v_customer_email text := 'customer@example.com';
    v_pro_email      text := 'pro@example.com';

    v_customer_id uuid;
    v_pro_id      uuid;

    v_conv1_id uuid;
    v_conv1_cust uuid;
    v_conv1_pro  uuid;

    v_conv2_id uuid;
    v_conv2_cust uuid;
    v_conv2_pro  uuid;

    v_conv3_id uuid;
    v_conv3_cust uuid;
    v_conv3_pro  uuid;

    v_msg_id uuid;
    v_reply_target_id uuid;
    v_edit_target_id uuid;
    v_delete_target_id uuid;
    v_react_target1_id uuid;
    v_react_target2_id uuid;
    v_last_seq bigint;
    v_cut_seq bigint;
    v_i int;

    v_c1_texts text[] := ARRAY[
        'Assalam o Alaikum! Thanks for accepting the offer.',
        'Wa Alaikum Assalam! Glad to work with you on this.',
        'Can you confirm your street and nearest landmark?',
        'Yes, near Block H market, house 42-B. Gate is dark green.',
        'Got it. Do you have a spare mixer tap already or should I bring options?',
        'Please bring two good brass options if possible.',
        'Sure, I will bring a standard Grohe-style and a local heavy brass one.',
        'What time can you arrive today?',
        'I can reach around 3:30 PM after finishing a nearby call.',
        '3:30 PM works well. Watchman will let you in.',
        'Just checking: is the main water valve accessible inside the kitchen?',
        'Yes, it is right under the sink cabinet on the left.',
        'Great, that saves time. Leaving Gulberg now.',
        'Okay, call me when you reach the market corner.'
    ];

    v_c2_texts text[] := ARRAY[
        'Hello! Reviewing the breaker panel details before I start.',
        'Hi! Yes, the 20A breaker trips whenever iron + microwave run together.',
        'Understood. I will bring a clamp meter and 32A/20A branded breakers.',
        'Sounds good. Please check the earthing wire too if possible.',
        'Will do. I am on site now and starting diagnostics.',
        'Thank you! Let me know what you find.',
        'Found loose neutral busbar screws causing heat buildup.',
        'Oh, good catch. Does the busbar need replacement?',
        'Cleaning and tightening + new 20A breaker will fix it safely.',
        'Go ahead with that, thanks.',
        'Breaker installed and load tested at 18A steady.',
        'Nice! Any tripping now?',
        'Zero tripping after 15 minutes under full load.',
        'Awesome, wrapping up check in the hallway.'
    ];

    v_c3_texts text[] := ARRAY[
        'Assalam o Alaikum, I am assigned to your pump shaft seal job.',
        'Wa Alaikum Assalam! When can you inspect the motor?',
        'I can drop by tomorrow morning at 10 AM.',
        '10 AM is fine. The pump is in the side gallery.',
        'Noted. Please keep the pump switched off tonight to avoid dry running.',
        'Done, I already switched off the main breaker for it.',
        'Perfect. Also bringing a spare pressure switch just in case.',
        'Please share the price if the pressure switch also needs replacing.',
        'A genuine pressure switch is around PKR 1,200 extra if needed.',
        'Fair enough, let us check it tomorrow morning.',
        'On my way now, traffic is light on Canal Road.',
        'Great, see you in 15 minutes!'
    ];
BEGIN
    -- 1. Verify both test accounts exist in auth.users
    SELECT id INTO v_customer_id
    FROM auth.users
    WHERE lower(email) = lower(trim(v_customer_email))
    LIMIT 1;

    IF v_customer_id IS NULL THEN
        RAISE EXCEPTION 'Test customer account "%" not found in auth.users. Update v_customer_email at the top of db/seed/005_chat_demo_data.sql.', v_customer_email;
    END IF;

    SELECT id INTO v_pro_id
    FROM auth.users
    WHERE lower(email) = lower(trim(v_pro_email))
    LIMIT 1;

    IF v_pro_id IS NULL THEN
        RAISE EXCEPTION 'Test professional account "%" not found in auth.users. Update v_pro_email at the top of db/seed/005_chat_demo_data.sql.', v_pro_email;
    END IF;

    -- Ensure conversations exist for any Assigned / In progress jobs missing one
    INSERT INTO public.conversations (job_id, customer_id, professional_id, created_at)
    SELECT j.id, j.customer_id, j.assigned_professional_id, j.updated_at
    FROM public.jobs j
    WHERE j.status IN ('Assigned', 'In progress')
      AND j.assigned_professional_id IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM public.conversations c WHERE c.job_id = j.id
      );

    -- 2. Select 3 existing Assigned / In progress conversations
    -- Conv 1: prefers a conversation where test customer is the customer
    SELECT c.id, c.customer_id, c.professional_id
    INTO v_conv1_id, v_conv1_cust, v_conv1_pro
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    WHERE j.status IN ('Assigned', 'In progress')
    ORDER BY (c.customer_id = v_customer_id) DESC, c.created_at DESC
    LIMIT 1;

    -- Conv 2: prefers a conversation where test pro is the professional (distinct from Conv 1)
    SELECT c.id, c.customer_id, c.professional_id
    INTO v_conv2_id, v_conv2_cust, v_conv2_pro
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    WHERE j.status IN ('Assigned', 'In progress')
      AND c.id IS DISTINCT FROM v_conv1_id
    ORDER BY (c.professional_id = v_pro_id) DESC, c.created_at DESC
    LIMIT 1;

    -- Conv 3: another Assigned / In progress conversation involving either test account if available
    SELECT c.id, c.customer_id, c.professional_id
    INTO v_conv3_id, v_conv3_cust, v_conv3_pro
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    WHERE j.status IN ('Assigned', 'In progress')
      AND c.id IS DISTINCT FROM v_conv1_id
      AND c.id IS DISTINCT FROM v_conv2_id
    ORDER BY ((c.customer_id = v_customer_id OR c.professional_id = v_pro_id)) DESC, c.created_at DESC
    LIMIT 1;

    IF v_conv1_id IS NULL OR v_conv2_id IS NULL OR v_conv3_id IS NULL THEN
        RAISE EXCEPTION 'At least 3 Assigned or In progress job conversations are required. Run db/seed/002_admin_demo_data.sql (and optionally 003/004) first.';
    END IF;

    -- 3. Remove any prior seeded chat demo messages from this script
    DELETE FROM public.messages
    WHERE id::text LIKE 'c5100000-0000-4000-8000-%';

    -- 4. Insert 14 messages in Conversation 1 (including reply, edit, delete, reactions, unread for customer)
    FOR v_i IN 1..array_length(v_c1_texts, 1) LOOP
        v_msg_id := ('c5100000-0000-4000-8000-' || lpad(v_i::text, 12, '0'))::uuid;
        INSERT INTO public.messages (
            id, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at
        )
        VALUES (
            v_msg_id,
            v_conv1_id,
            CASE WHEN v_i % 2 = 1 THEN v_conv1_cust ELSE v_conv1_pro END,
            ('c5200000-0000-4000-8000-' || lpad(v_i::text, 12, '0'))::uuid,
            CASE WHEN v_i = 10 THEN '' ELSE v_c1_texts[v_i] END,
            CASE WHEN v_i = 7 AND v_reply_target_id IS NOT NULL THEN v_reply_target_id ELSE NULL END,
            '[]'::jsonb,
            CASE WHEN v_i = 6 THEN now() - interval '2 hours' ELSE NULL END,
            CASE WHEN v_i = 10 THEN now() - interval '90 minutes' ELSE NULL END,
            now() - ((45 - v_i) * interval '10 minutes')
        );

        IF v_i = 5 THEN
            v_reply_target_id := v_msg_id;
        END IF;
        IF v_i = 6 THEN
            v_edit_target_id := v_msg_id;
        END IF;
        IF v_i = 7 THEN
            v_react_target1_id := v_msg_id;
        END IF;
        IF v_i = 10 THEN
            v_delete_target_id := v_msg_id;
        END IF;
    END LOOP;

    -- Add an image-only message (metadata only, no file) as message #15 in Conversation 1
    INSERT INTO public.messages (
        id, conversation_id, sender_id, client_id, body, attachments, created_at
    )
    VALUES (
        'c5100000-0000-4000-8000-000000000015'::uuid,
        v_conv1_id,
        v_conv1_pro,
        'c5200000-0000-4000-8000-000000000015'::uuid,
        '',
        jsonb_build_array(
            jsonb_build_object(
                'path', v_conv1_id::text || '/c5200000-0000-4000-8000-000000000015/0-sample-fitting.jpg',
                'name', 'sample-fitting.jpg',
                'mime', 'image/jpeg',
                'size', 245760,
                'width', 1200,
                'height', 900
            )
        ),
        now() - interval '20 minutes'
    );

    -- 5. Insert 14 messages in Conversation 2 (unread for professional)
    FOR v_i IN 1..array_length(v_c2_texts, 1) LOOP
        v_msg_id := ('c5100000-0000-4000-8000-' || lpad((15 + v_i)::text, 12, '0'))::uuid;
        INSERT INTO public.messages (
            id, conversation_id, sender_id, client_id, body, created_at
        )
        VALUES (
            v_msg_id,
            v_conv2_id,
            CASE WHEN v_i % 2 = 1 THEN v_conv2_pro ELSE v_conv2_cust END,
            ('c5200000-0000-4000-8000-' || lpad((15 + v_i)::text, 12, '0'))::uuid,
            v_c2_texts[v_i],
            now() - ((35 - v_i) * interval '12 minutes')
        );

        IF v_i = 11 THEN
            v_react_target2_id := v_msg_id;
        END IF;
    END LOOP;

    -- 6. Insert 12 messages in Conversation 3 (total 41 messages across 3 conversations)
    FOR v_i IN 1..array_length(v_c3_texts, 1) LOOP
        v_msg_id := ('c5100000-0000-4000-8000-' || lpad((29 + v_i)::text, 12, '0'))::uuid;
        INSERT INTO public.messages (
            id, conversation_id, sender_id, client_id, body, created_at
        )
        VALUES (
            v_msg_id,
            v_conv3_id,
            CASE WHEN v_i % 2 = 1 THEN v_conv3_pro ELSE v_conv3_cust END,
            ('c5200000-0000-4000-8000-' || lpad((29 + v_i)::text, 12, '0'))::uuid,
            v_c3_texts[v_i],
            now() - ((25 - v_i) * interval '8 minutes')
        );
    END LOOP;

    -- 7. Add reactions
    IF v_react_target1_id IS NOT NULL THEN
        INSERT INTO public.message_reactions (message_id, user_id, emoji)
        VALUES
            (v_react_target1_id, v_conv1_cust, '👍'),
            (v_react_target1_id, v_conv1_cust, '🙏')
        ON CONFLICT DO NOTHING;
    END IF;

    IF v_react_target2_id IS NOT NULL THEN
        INSERT INTO public.message_reactions (message_id, user_id, emoji)
        VALUES
            (v_react_target2_id, v_conv2_cust, '❤️'),
            (v_react_target2_id, v_conv2_cust, '✅')
        ON CONFLICT DO NOTHING;
    END IF;

    -- 8. Refresh denormalized conversation summaries and leave trailing unread messages
    -- Conv 1: leave last 2 pro messages unread for customer
    SELECT max(seq) INTO v_last_seq FROM public.messages WHERE conversation_id = v_conv1_id;
    SELECT COALESCE(min(seq), 0) INTO v_cut_seq
    FROM (
        SELECT seq FROM public.messages
        WHERE conversation_id = v_conv1_id AND sender_id = v_conv1_pro AND deleted_at IS NULL
        ORDER BY seq DESC LIMIT 2
    ) sub;

    UPDATE public.conversations c
    SET last_message_seq = lm.seq,
        last_message_at = lm.created_at,
        last_message_sender_id = lm.sender_id,
        last_message_preview = lm.preview,
        customer_last_read_seq = GREATEST(0, COALESCE(v_cut_seq, v_last_seq) - 1),
        professional_last_read_seq = COALESCE(v_last_seq, 0)
    FROM (
        SELECT seq, created_at, sender_id,
               public.chat_make_preview(body, attachments, deleted_at) AS preview
        FROM public.messages
        WHERE conversation_id = v_conv1_id
        ORDER BY seq DESC
        LIMIT 1
    ) lm
    WHERE c.id = v_conv1_id;

    -- Conv 2: leave last 2 customer messages unread for professional
    SELECT max(seq) INTO v_last_seq FROM public.messages WHERE conversation_id = v_conv2_id;
    SELECT COALESCE(min(seq), 0) INTO v_cut_seq
    FROM (
        SELECT seq FROM public.messages
        WHERE conversation_id = v_conv2_id AND sender_id = v_conv2_cust AND deleted_at IS NULL
        ORDER BY seq DESC LIMIT 2
    ) sub;

    UPDATE public.conversations c
    SET last_message_seq = lm.seq,
        last_message_at = lm.created_at,
        last_message_sender_id = lm.sender_id,
        last_message_preview = lm.preview,
        customer_last_read_seq = COALESCE(v_last_seq, 0),
        professional_last_read_seq = GREATEST(0, COALESCE(v_cut_seq, v_last_seq) - 1)
    FROM (
        SELECT seq, created_at, sender_id,
               public.chat_make_preview(body, attachments, deleted_at) AS preview
        FROM public.messages
        WHERE conversation_id = v_conv2_id
        ORDER BY seq DESC
        LIMIT 1
    ) lm
    WHERE c.id = v_conv2_id;

    -- Conv 3: leave 1 message unread for each side
    SELECT max(seq) INTO v_last_seq FROM public.messages WHERE conversation_id = v_conv3_id;
    UPDATE public.conversations c
    SET last_message_seq = lm.seq,
        last_message_at = lm.created_at,
        last_message_sender_id = lm.sender_id,
        last_message_preview = lm.preview,
        customer_last_read_seq = GREATEST(0, COALESCE(v_last_seq, 0) - 2),
        professional_last_read_seq = GREATEST(0, COALESCE(v_last_seq, 0) - 1)
    FROM (
        SELECT seq, created_at, sender_id,
               public.chat_make_preview(body, attachments, deleted_at) AS preview
        FROM public.messages
        WHERE conversation_id = v_conv3_id
        ORDER BY seq DESC
        LIMIT 1
    ) lm
    WHERE c.id = v_conv3_id;

    RAISE NOTICE 'Seeded 41 demo chat messages across conversations %, %, % for customer % and professional %.',
        v_conv1_id, v_conv2_id, v_conv3_id, v_customer_email, v_pro_email;
END $$;

COMMIT;
