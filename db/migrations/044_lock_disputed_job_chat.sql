-- ==============================================================================
-- Migration: 044_lock_disputed_job_chat.sql
-- Purpose: Keep disputed job chat history readable while preventing customers
--          and professionals from sending new messages or toggling reactions
--          once a job is marked Disputed.
-- Run order: 44 (run after migrations 001 through 043).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Update send_message to allow only Assigned and In progress jobs
--    (preserves image + voice attachment validation from 036_chat_voice_messages.sql)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.send_message(
    p_conversation_id uuid,
    p_client_id uuid,
    p_body text,
    p_reply_to uuid DEFAULT NULL,
    p_attachments jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_sender_name text;
    v_conv record;
    v_job_status text;
    v_existing public.messages%ROWTYPE;
    v_clean_body text;
    v_attachments jsonb;
    v_att jsonb;
    v_att_path text;
    v_att_name text;
    v_att_mime text;
    v_att_size bigint;
    v_att_w int;
    v_att_h int;
    v_att_duration numeric;
    v_min_count int;
    v_hour_count int;
    v_inserted public.messages%ROWTYPE;
    v_preview text;
    v_other_id uuid;
    v_other_read_seq bigint;
    v_has_other_unread boolean;
    v_recent_notif boolean;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to send messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(is_suspended, false), COALESCE(NULLIF(btrim(full_name), ''), 'User')
    INTO v_is_suspended, v_sender_name
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended or missing accounts cannot send messages.'
            USING ERRCODE = '42501';
    END IF;

    IF p_conversation_id IS NULL OR p_client_id IS NULL THEN
        RAISE EXCEPTION 'invalid_input: Conversation ID and client ID are required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.id, c.job_id, c.customer_id, c.professional_id,
           c.customer_last_read_seq, c.professional_last_read_seq
    INTO v_conv
    FROM public.conversations c
    WHERE c.id = p_conversation_id
    FOR UPDATE;

    IF NOT FOUND OR (v_conv.customer_id <> v_user_id AND v_conv.professional_id <> v_user_id) THEN
        RAISE EXCEPTION 'not_participant: You are not a participant of this conversation.'
            USING ERRCODE = '42501';
    END IF;

    -- Idempotency: return existing message unchanged when client_id already exists
    SELECT *
    INTO v_existing
    FROM public.messages m
    WHERE m.conversation_id = p_conversation_id
      AND m.client_id = p_client_id
    LIMIT 1;

    IF FOUND THEN
        RETURN to_jsonb(v_existing);
    END IF;

    SELECT j.status
    INTO v_job_status
    FROM public.jobs j
    WHERE j.id = v_conv.job_id;

    -- Completed, Cancelled, Expired, and Disputed jobs remain read-only
    IF v_job_status IS NULL OR v_job_status NOT IN ('Assigned', 'In progress') THEN
        RAISE EXCEPTION 'conversation_closed: This conversation is closed because the job is %.', COALESCE(v_job_status, 'unavailable')
            USING ERRCODE = 'P0001';
    END IF;

    v_clean_body := btrim(COALESCE(p_body, ''));
    IF length(v_clean_body) > 2000 THEN
        RAISE EXCEPTION 'invalid_input: Message cannot exceed 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    v_attachments := COALESCE(p_attachments, '[]'::jsonb);
    IF jsonb_typeof(v_attachments) <> 'array' THEN
        RAISE EXCEPTION 'invalid_input: Attachments must be a JSON array.'
            USING ERRCODE = '22023';
    END IF;

    IF jsonb_array_length(v_attachments) > 3 THEN
        RAISE EXCEPTION 'invalid_input: At most 3 attachments are allowed per message.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_body) = 0 AND jsonb_array_length(v_attachments) = 0 THEN
        RAISE EXCEPTION 'invalid_input: Message must contain text or at least one attachment.'
            USING ERRCODE = '22023';
    END IF;

    IF p_reply_to IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1
            FROM public.messages m
            WHERE m.id = p_reply_to
              AND m.conversation_id = p_conversation_id
        ) THEN
            RAISE EXCEPTION 'invalid_input: Reply target must belong to the same conversation.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    FOR v_att IN SELECT value FROM jsonb_array_elements(v_attachments)
    LOOP
        IF jsonb_typeof(v_att) <> 'object' THEN
            RAISE EXCEPTION 'invalid_input: Invalid attachment metadata.'
                USING ERRCODE = '22023';
        END IF;

        v_att_path := COALESCE(v_att->>'path', '');
        v_att_name := btrim(COALESCE(v_att->>'name', ''));
        v_att_mime := COALESCE(v_att->>'mime', '');

        IF v_att_path = ''
           OR position('..' IN v_att_path) > 0
           OR left(v_att_path, length(p_conversation_id::text) + 1) <> (p_conversation_id::text || '/')
           OR v_att_name = '' THEN
            RAISE EXCEPTION 'invalid_input: Invalid attachment path or name.'
                USING ERRCODE = '22023';
        END IF;

        IF v_att_mime IN ('image/jpeg', 'image/png', 'image/webp') THEN
            BEGIN
                v_att_size := (v_att->>'size')::bigint;
                v_att_w := (v_att->>'width')::int;
                v_att_h := (v_att->>'height')::int;
            EXCEPTION
                WHEN OTHERS THEN
                    RAISE EXCEPTION 'invalid_input: Attachment size and dimensions must be integers.'
                        USING ERRCODE = '22023';
            END;

            IF v_att_size IS NULL OR v_att_size < 1 OR v_att_size > 5242880
               OR v_att_w IS NULL OR v_att_w < 1 OR v_att_h IS NULL OR v_att_h < 1 THEN
                RAISE EXCEPTION 'invalid_input: Attachment exceeds 5 MB limit or has invalid dimensions.'
                    USING ERRCODE = '22023';
            END IF;
        ELSIF v_att_mime IN ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav') THEN
            BEGIN
                v_att_size := (v_att->>'size')::bigint;
            EXCEPTION
                WHEN OTHERS THEN
                    RAISE EXCEPTION 'invalid_input: Voice attachment size must be an integer.'
                        USING ERRCODE = '22023';
            END;

            IF v_att_size IS NULL OR v_att_size < 1 OR v_att_size > 5242880 THEN
                RAISE EXCEPTION 'invalid_input: Voice message must be 5 MB or smaller.'
                    USING ERRCODE = '22023';
            END IF;

            IF v_att ? 'duration_seconds' AND v_att->>'duration_seconds' IS NOT NULL THEN
                BEGIN
                    v_att_duration := (v_att->>'duration_seconds')::numeric;
                EXCEPTION
                    WHEN OTHERS THEN
                        RAISE EXCEPTION 'invalid_input: Voice duration must be numeric.'
                            USING ERRCODE = '22023';
                END;

                IF v_att_duration < 0 OR v_att_duration > 300 THEN
                    RAISE EXCEPTION 'invalid_input: Voice message cannot exceed 5 minutes.'
                        USING ERRCODE = '22023';
                END IF;
            END IF;
        ELSE
            RAISE EXCEPTION 'invalid_input: Unsupported attachment type.'
                USING ERRCODE = '22023';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM storage.objects so
            WHERE so.bucket_id = 'chat-attachments'
              AND so.name = v_att_path
        ) THEN
            RAISE EXCEPTION 'invalid_input: Uploaded attachment file was not found in storage.'
                USING ERRCODE = '22023';
        END IF;
    END LOOP;

    -- Rate limit: 20/minute and 300/hour per sender
    SELECT
        count(*) FILTER (WHERE m.created_at > now() - interval '1 minute'),
        count(*)
    INTO v_min_count, v_hour_count
    FROM public.messages m
    WHERE m.sender_id = v_user_id
      AND m.created_at > now() - interval '1 hour';

    IF v_min_count >= 20 OR v_hour_count >= 300 THEN
        RAISE EXCEPTION 'rate_limited: You are sending messages too quickly. Please wait a moment.'
            USING ERRCODE = 'P0001';
    END IF;

    BEGIN
        INSERT INTO public.messages (
            conversation_id,
            sender_id,
            client_id,
            body,
            reply_to_id,
            attachments
        )
        VALUES (
            p_conversation_id,
            v_user_id,
            p_client_id,
            v_clean_body,
            p_reply_to,
            v_attachments
        )
        RETURNING * INTO v_inserted;
    EXCEPTION
        WHEN unique_violation THEN
            SELECT *
            INTO v_existing
            FROM public.messages m
            WHERE m.conversation_id = p_conversation_id
              AND m.client_id = p_client_id
            LIMIT 1;
            IF FOUND THEN
                RETURN to_jsonb(v_existing);
            END IF;
            RAISE;
    END;

    v_preview := public.chat_make_preview(v_inserted.body, v_inserted.attachments, v_inserted.deleted_at);

    UPDATE public.conversations
    SET last_message_seq = v_inserted.seq,
        last_message_at = v_inserted.created_at,
        last_message_sender_id = v_inserted.sender_id,
        last_message_preview = v_preview
    WHERE id = p_conversation_id;

    IF v_user_id = v_conv.customer_id THEN
        v_other_id := v_conv.professional_id;
        v_other_read_seq := v_conv.professional_last_read_seq;
    ELSE
        v_other_id := v_conv.customer_id;
        v_other_read_seq := v_conv.customer_last_read_seq;
    END IF;

    IF v_other_id IS DISTINCT FROM v_user_id THEN
        SELECT EXISTS (
            SELECT 1
            FROM public.messages m
            WHERE m.conversation_id = p_conversation_id
              AND m.sender_id = v_user_id
              AND m.deleted_at IS NULL
              AND m.seq > v_other_read_seq
              AND m.seq < v_inserted.seq
        ) INTO v_has_other_unread;

        SELECT EXISTS (
            SELECT 1
            FROM public.notifications n
            WHERE n.user_id = v_other_id
              AND n.type = 'new_message'
              AND n.payload->>'conversation_id' = p_conversation_id::text
              AND n.created_at > now() - interval '10 minutes'
        ) INTO v_recent_notif;

        IF NOT v_has_other_unread AND NOT v_recent_notif THEN
            INSERT INTO public.notifications (user_id, type, payload, created_at)
            VALUES (
                v_other_id,
                'new_message',
                jsonb_build_object(
                    'conversation_id', p_conversation_id,
                    'job_id', v_conv.job_id,
                    'sender_name', v_sender_name
                ),
                now()
            );
        END IF;
    END IF;

    RETURN to_jsonb(v_inserted);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) FROM public;
REVOKE EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) TO authenticated;

-- ------------------------------------------------------------------------------
-- 2. Update toggle_reaction to block reactions on closed/disputed jobs
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_reaction(
    p_message_id uuid,
    p_emoji text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_msg record;
    v_removed int;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to react to messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(is_suspended, false) INTO v_is_suspended
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended accounts cannot react to messages.'
            USING ERRCODE = '42501';
    END IF;

    IF p_emoji IS NULL OR p_emoji NOT IN ('👍', '❤️', '😂', '😮', '🙏', '✅') THEN
        RAISE EXCEPTION 'invalid_input: Unsupported reaction emoji.'
            USING ERRCODE = '22023';
    END IF;

    SELECT m.id, m.conversation_id, m.deleted_at, c.customer_id, c.professional_id, j.status AS job_status
    INTO v_msg
    FROM public.messages m
    JOIN public.conversations c ON c.id = m.conversation_id
    JOIN public.jobs j ON j.id = c.job_id
    WHERE m.id = p_message_id;

    IF NOT FOUND OR (v_msg.customer_id <> v_user_id AND v_msg.professional_id <> v_user_id) THEN
        RAISE EXCEPTION 'not_participant: You are not a participant of this conversation.'
            USING ERRCODE = '42501';
    END IF;

    IF v_msg.job_status IS NULL OR v_msg.job_status NOT IN ('Assigned', 'In progress') THEN
        RAISE EXCEPTION 'conversation_closed: This conversation is closed because the job is %.', COALESCE(v_msg.job_status, 'unavailable')
            USING ERRCODE = 'P0001';
    END IF;

    IF v_msg.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'not_allowed: Cannot react to a deleted message.'
            USING ERRCODE = 'P0001';
    END IF;

    DELETE FROM public.message_reactions
    WHERE message_id = p_message_id
      AND user_id = v_user_id
      AND emoji = p_emoji;
    GET DIAGNOSTICS v_removed = ROW_COUNT;

    IF v_removed > 0 THEN
        RETURN jsonb_build_object(
            'message_id', p_message_id,
            'emoji', p_emoji,
            'reacted', false
        );
    END IF;

    INSERT INTO public.message_reactions (message_id, user_id, emoji)
    VALUES (p_message_id, v_user_id, p_emoji)
    ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object(
        'message_id', p_message_id,
        'emoji', p_emoji,
        'reacted', true
    );
END;
$$;

COMMENT ON FUNCTION public.toggle_reaction(uuid, text) IS
    'Toggles one of the six allowed emoji reactions on a message for a conversation participant while the job is Assigned or In progress.';

REVOKE EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) TO authenticated;
