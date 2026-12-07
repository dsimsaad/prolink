-- ==============================================================================
-- Migration: 036_chat_voice_messages.sql
-- Purpose: Allow audio voice-message attachments in chat-attachments storage and
--          send_message RPC while keeping Completed jobs locked as read-only
--          (preserving 026_lock_completed_job_chat.sql).
-- Run order: 36 (run after migrations 001 through 035).
--
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING IN SUPABASE SQL EDITOR.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Allow audio MIME types in the private chat-attachments bucket
-- ------------------------------------------------------------------------------
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav'
]
WHERE id = 'chat-attachments';

-- ------------------------------------------------------------------------------
-- 2. Update chat_make_preview to label voice-only messages clearly
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.chat_make_preview(
    p_body text,
    p_attachments jsonb DEFAULT '[]'::jsonb,
    p_deleted_at timestamptz DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
    v_collapsed text;
    v_att_count int;
    v_audio_count int;
BEGIN
    IF p_deleted_at IS NOT NULL THEN
        RETURN '';
    END IF;

    v_collapsed := btrim(regexp_replace(COALESCE(p_body, ''), '\s+', ' ', 'g'));
    IF length(v_collapsed) > 0 THEN
        IF length(v_collapsed) > 80 THEN
            RETURN left(v_collapsed, 77) || '...';
        END IF;
        RETURN v_collapsed;
    END IF;

    IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array' THEN
        RETURN '';
    END IF;

    v_att_count := jsonb_array_length(p_attachments);
    IF v_att_count <= 0 THEN
        RETURN '';
    END IF;

    SELECT count(*) FILTER (WHERE COALESCE(elem->>'mime', '') LIKE 'audio/%')
    INTO v_audio_count
    FROM jsonb_array_elements(p_attachments) elem;

    IF v_att_count = 1 AND v_audio_count = 1 THEN
        RETURN 'Voice message';
    ELSIF v_att_count > 1 AND v_audio_count = v_att_count THEN
        RETURN v_att_count::text || ' voice messages';
    ELSIF v_att_count = 1 THEN
        RETURN 'Photo';
    ELSE
        RETURN v_att_count::text || ' photos';
    END IF;
END;
$$;

COMMENT ON FUNCTION public.chat_make_preview(text, jsonb, timestamptz) IS
    'Builds the 80-character conversation list preview with whitespace collapsed ("Voice message"/"Photo" for attachment-only, empty for deleted).';

-- ------------------------------------------------------------------------------
-- 3. Update send_message to accept image AND audio voice attachments
--    (keeps 026_lock_completed_job_chat.sql job status restriction intact)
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

    -- Completed jobs remain read-only: only Assigned, In progress, and Disputed jobs accept new messages
    IF v_job_status IS NULL OR v_job_status NOT IN ('Assigned', 'In progress', 'Disputed') THEN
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
