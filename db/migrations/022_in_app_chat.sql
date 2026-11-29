-- ==============================================================================
-- Migration: 022_in_app_chat.sql
-- Purpose: Complete database schema, SECURITY DEFINER RPCs, triggers, RLS
--          policies (including realtime.messages), and private storage bucket
--          for ProLink's 1-on-1 in-app chat module.
-- Run order: 22 (run after migrations 001 through 021).
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- Chat Configuration Constants (documented once here and matched in SQL below)
-- ------------------------------------------------------------------------------
--   MAX_BODY_LENGTH          = 2000 characters
--   MAX_ATTACHMENTS          = 3 images per message
--   MAX_ATTACHMENT_BYTES     = 5242880 bytes (5 MB)
--   ALLOWED_IMAGE_MIMES      = ('image/jpeg', 'image/png', 'image/webp')
--   PREVIEW_MAX_CHARS        = 80 characters (collapsed whitespace)
--   EDIT_WINDOW              = 15 minutes from message creation
--   RATE_LIMIT_PER_MINUTE    = 20 messages per user per rolling 1 minute
--   RATE_LIMIT_PER_HOUR      = 300 messages per user per rolling 1 hour
--   NOTIFY_COOLDOWN          = 10 minutes per conversation for 'new_message'
--   ALLOWED_REACTIONS        = ('👍', '❤️', '😂', '😮', '🙏', '✅')
--   INBOX_DEFAULT_LIMIT      = 30 conversations
--   CHAT_BUCKET_ID           = 'chat-attachments'
-- ------------------------------------------------------------------------------

-- ------------------------------------------------------------------------------
-- 1. Extend public.messages for logical ordering, idempotency, replies, edits,
--    soft deletes, and image attachments
-- ------------------------------------------------------------------------------

ALTER TABLE public.messages
    ADD COLUMN IF NOT EXISTS seq bigint GENERATED ALWAYS AS IDENTITY,
    ADD COLUMN IF NOT EXISTS client_id uuid NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS edited_at timestamptz,
    ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- Drop the original 001_core_schema CHECK on body (1..2000) so soft-deleted or
-- image-only messages can carry an empty body while non-deleted messages stay
-- constrained to having text OR at least one attachment.
DO $$
DECLARE
    v_constraint_name text;
BEGIN
    FOR v_constraint_name IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'public'
          AND t.relname = 'messages'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%body%'
    LOOP
        EXECUTE format('ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
    END LOOP;
END $$;

ALTER TABLE public.messages
    DROP CONSTRAINT IF EXISTS chk_messages_body_length,
    DROP CONSTRAINT IF EXISTS chk_messages_attachments_array,
    DROP CONSTRAINT IF EXISTS chk_messages_non_empty_unless_deleted,
    DROP CONSTRAINT IF EXISTS uq_messages_conversation_client_id;

ALTER TABLE public.messages
    ADD CONSTRAINT chk_messages_body_length
        CHECK (length(body) <= 2000),
    ADD CONSTRAINT chk_messages_attachments_array
        CHECK (jsonb_typeof(attachments) = 'array' AND jsonb_array_length(attachments) <= 3),
    ADD CONSTRAINT chk_messages_non_empty_unless_deleted
        CHECK (
            deleted_at IS NOT NULL
            OR length(btrim(body)) > 0
            OR jsonb_array_length(attachments) > 0
        ),
    ADD CONSTRAINT uq_messages_conversation_client_id
        UNIQUE (conversation_id, client_id);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_seq_desc
    ON public.messages (conversation_id, seq DESC);

CREATE INDEX IF NOT EXISTS idx_messages_sender_created_desc
    ON public.messages (sender_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 2. Extend public.conversations with per-participant read markers and
--    denormalized last-message summary fields, then backfill existing rows
-- ------------------------------------------------------------------------------

ALTER TABLE public.conversations
    ADD COLUMN IF NOT EXISTS customer_last_read_seq bigint NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS professional_last_read_seq bigint NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_message_seq bigint,
    ADD COLUMN IF NOT EXISTS last_message_at timestamptz,
    ADD COLUMN IF NOT EXISTS last_message_sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS last_message_preview text;

CREATE INDEX IF NOT EXISTS idx_conversations_last_seq_desc
    ON public.conversations (last_message_seq DESC NULLS LAST, created_at DESC);

-- ------------------------------------------------------------------------------
-- 3. Preview formatting helper (reused by backfill, RPCs, and triggers)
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

    v_att_count := CASE
        WHEN p_attachments IS NOT NULL AND jsonb_typeof(p_attachments) = 'array'
            THEN jsonb_array_length(p_attachments)
        ELSE 0
    END;

    IF v_att_count = 1 THEN
        RETURN 'Photo';
    ELSIF v_att_count > 1 THEN
        RETURN v_att_count::text || ' photos';
    END IF;

    RETURN '';
END;
$$;

COMMENT ON FUNCTION public.chat_make_preview(text, jsonb, timestamptz) IS
    'Builds the 80-character conversation list preview with whitespace collapsed ("Photo"/"N photos" for image-only, empty for deleted).';

-- Backfill existing conversations from their latest message
WITH latest_messages AS (
    SELECT DISTINCT ON (m.conversation_id)
        m.conversation_id,
        m.seq,
        m.created_at,
        m.sender_id,
        public.chat_make_preview(m.body, m.attachments, m.deleted_at) AS preview
    FROM public.messages m
    ORDER BY m.conversation_id, m.seq DESC
)
UPDATE public.conversations c
SET last_message_seq = lm.seq,
    last_message_at = lm.created_at,
    last_message_sender_id = lm.sender_id,
    last_message_preview = lm.preview
FROM latest_messages lm
WHERE c.id = lm.conversation_id
  AND (
      c.last_message_seq IS DISTINCT FROM lm.seq
      OR c.last_message_preview IS DISTINCT FROM lm.preview
  );

-- ------------------------------------------------------------------------------
-- 4. Create public.message_reactions (read-only via RLS; written via RPC)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.message_reactions (
    message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    emoji text NOT NULL CHECK (emoji IN ('👍', '❤️', '😂', '😮', '🙏', '✅')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id, emoji)
);

COMMENT ON TABLE public.message_reactions IS
    'Per-user emoji reactions on chat messages (restricted to six fixed emoji; written via toggle_reaction RPC).';

CREATE INDEX IF NOT EXISTS idx_message_reactions_message_id
    ON public.message_reactions (message_id);

ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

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
                  OR (public.is_admin() AND j.status = 'Disputed')
              )
        )
    );

-- ------------------------------------------------------------------------------
-- 5. Lock down direct client writes on messages, conversations, and reactions
-- ------------------------------------------------------------------------------

-- Keep messages_select_participants (006_admin_portal.sql) and
-- conversations_select_participants (003_rls.sql) intact.
-- Remove all direct client INSERT/UPDATE/DELETE policies so writes happen only
-- through validated SECURITY DEFINER functions.
DROP POLICY IF EXISTS "messages_insert_sender" ON public.messages;
DROP POLICY IF EXISTS "messages_update_sender" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_sender" ON public.messages;
DROP POLICY IF EXISTS "conversations_insert_customer" ON public.conversations;
DROP POLICY IF EXISTS "conversations_update_participants" ON public.conversations;

-- ------------------------------------------------------------------------------
-- 6. Safe Topic, Storage Path, and Participant Helpers
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.chat_topic_conversation_id(p_topic text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_topic ~ '^chat:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            THEN substring(p_topic FROM 6)::uuid
        ELSE NULL
    END;
$$;

CREATE OR REPLACE FUNCTION public.inbox_topic_user_id(p_topic text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_topic ~ '^inbox:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            THEN substring(p_topic FROM 7)::uuid
        ELSE NULL
    END;
$$;

CREATE OR REPLACE FUNCTION public.storage_chat_conversation_id(p_object_name text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT CASE
        WHEN split_part(COALESCE(p_object_name, ''), '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            THEN split_part(p_object_name, '/', 1)::uuid
        ELSE NULL
    END;
$$;

CREATE OR REPLACE FUNCTION public.chat_is_participant(
    p_conversation_id uuid,
    p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_conversation_id IS NULL OR p_user_id IS NULL THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.conversations c
            JOIN public.profiles p ON p.id = p_user_id
            WHERE c.id = p_conversation_id
              AND COALESCE(p.is_suspended, false) = false
              AND (c.customer_id = p_user_id OR c.professional_id = p_user_id)
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.chat_is_disputed_admin(
    p_conversation_id uuid,
    p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT CASE
        WHEN p_conversation_id IS NULL OR p_user_id IS NULL THEN false
        ELSE EXISTS (
            SELECT 1
            FROM public.conversations c
            JOIN public.jobs j ON j.id = c.job_id
            JOIN public.profiles p ON p.id = p_user_id
            WHERE c.id = p_conversation_id
              AND j.status = 'Disputed'
              AND p.role = 'admin'
              AND COALESCE(p.is_suspended, false) = false
        )
    END;
$$;

-- ------------------------------------------------------------------------------
-- 7. Chat RPC Functions
-- ------------------------------------------------------------------------------

-- 7.1 send_message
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

    IF v_job_status IS NULL OR v_job_status NOT IN ('Assigned', 'In progress', 'Completed', 'Disputed') THEN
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
        RAISE EXCEPTION 'invalid_input: At most 3 image attachments are allowed per message.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_body) = 0 AND jsonb_array_length(v_attachments) = 0 THEN
        RAISE EXCEPTION 'invalid_input: Message must contain text or at least one image.'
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

    -- Validate each attachment object and confirm its file exists in storage.objects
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
           OR v_att_name = ''
           OR v_att_mime NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
            RAISE EXCEPTION 'invalid_input: Invalid attachment path, name, or image type.'
                USING ERRCODE = '22023';
        END IF;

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

    -- Throttled new_message notification for the other participant (never includes message text)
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

COMMENT ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) IS
    'Idempotent, rate-limited chat send RPC. Updates conversation summary and emits throttled new_message notifications.';

REVOKE EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) FROM public;
REVOKE EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.send_message(uuid, uuid, text, uuid, jsonb) TO authenticated;

-- 7.2 edit_message
CREATE OR REPLACE FUNCTION public.edit_message(
    p_message_id uuid,
    p_body text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_msg public.messages%ROWTYPE;
    v_job_status text;
    v_last_seq bigint;
    v_clean_body text;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to edit messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(is_suspended, false) INTO v_is_suspended
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended accounts cannot edit messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_msg
    FROM public.messages m
    WHERE m.id = p_message_id
    FOR UPDATE;

    IF NOT FOUND OR v_msg.sender_id <> v_user_id THEN
        RAISE EXCEPTION 'not_allowed: You can only edit your own messages.'
            USING ERRCODE = '42501';
    END IF;

    IF v_msg.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'not_allowed: Deleted messages cannot be edited.'
            USING ERRCODE = 'P0001';
    END IF;

    SELECT j.status, c.last_message_seq
    INTO v_job_status, v_last_seq
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    WHERE c.id = v_msg.conversation_id;

    IF v_job_status = 'Disputed' THEN
        RAISE EXCEPTION 'not_allowed: Messages cannot be edited while a job is disputed.'
            USING ERRCODE = 'P0001';
    END IF;

    IF now() > v_msg.created_at + interval '15 minutes' THEN
        RAISE EXCEPTION 'edit_window_over: Messages can only be edited within 15 minutes of sending.'
            USING ERRCODE = 'P0001';
    END IF;

    v_clean_body := btrim(COALESCE(p_body, ''));
    IF length(v_clean_body) > 2000 THEN
        RAISE EXCEPTION 'invalid_input: Message cannot exceed 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    IF length(v_clean_body) = 0 AND jsonb_array_length(v_msg.attachments) = 0 THEN
        RAISE EXCEPTION 'invalid_input: Message cannot be empty.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.messages
    SET body = v_clean_body,
        edited_at = now()
    WHERE id = p_message_id
    RETURNING * INTO v_msg;

    IF v_msg.seq = v_last_seq THEN
        UPDATE public.conversations
        SET last_message_preview = public.chat_make_preview(v_msg.body, v_msg.attachments, v_msg.deleted_at)
        WHERE id = v_msg.conversation_id;
    END IF;

    RETURN to_jsonb(v_msg);
END;
$$;

COMMENT ON FUNCTION public.edit_message(uuid, text) IS
    'Edits a user message within 15 minutes when not deleted and job is not Disputed.';

REVOKE EXECUTE ON FUNCTION public.edit_message(uuid, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.edit_message(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.edit_message(uuid, text) TO authenticated;

-- 7.3 delete_message
-- Note: Stored image files in chat-attachments are removed by the client via
-- the Supabase Storage API (`supabase.storage.from('chat-attachments').remove(...)`).
-- Deleting storage.objects rows directly in SQL does not remove the underlying file.
CREATE OR REPLACE FUNCTION public.delete_message(
    p_message_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_msg public.messages%ROWTYPE;
    v_job_status text;
    v_last_seq bigint;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to delete messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(is_suspended, false) INTO v_is_suspended
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended accounts cannot delete messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_msg
    FROM public.messages m
    WHERE m.id = p_message_id
    FOR UPDATE;

    IF NOT FOUND OR v_msg.sender_id <> v_user_id THEN
        RAISE EXCEPTION 'not_allowed: You can only delete your own messages.'
            USING ERRCODE = '42501';
    END IF;

    SELECT j.status, c.last_message_seq
    INTO v_job_status, v_last_seq
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    WHERE c.id = v_msg.conversation_id;

    IF v_job_status = 'Disputed' THEN
        RAISE EXCEPTION 'not_allowed: Messages cannot be deleted while a job is disputed.'
            USING ERRCODE = 'P0001';
    END IF;

    IF v_msg.deleted_at IS NOT NULL THEN
        RETURN to_jsonb(v_msg);
    END IF;

    UPDATE public.messages
    SET deleted_at = now(),
        body = '',
        attachments = '[]'::jsonb
    WHERE id = p_message_id
    RETURNING * INTO v_msg;

    DELETE FROM public.message_reactions
    WHERE message_id = p_message_id;

    IF v_msg.seq = v_last_seq THEN
        UPDATE public.conversations
        SET last_message_preview = ''
        WHERE id = v_msg.conversation_id;
    END IF;

    RETURN to_jsonb(v_msg);
END;
$$;

COMMENT ON FUNCTION public.delete_message(uuid) IS
    'Soft-deletes a user message (clears text, attachments, and reactions; blocked when job is Disputed).';

REVOKE EXECUTE ON FUNCTION public.delete_message(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.delete_message(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_message(uuid) TO authenticated;

-- 7.4 mark_conversation_read
CREATE OR REPLACE FUNCTION public.mark_conversation_read(
    p_conversation_id uuid,
    p_up_to_seq bigint
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_is_suspended boolean;
    v_conv record;
    v_highest_seq bigint;
    v_clamped_seq bigint;
    v_next_seq bigint;
BEGIN
    v_user_id := (SELECT auth.uid());
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'not_allowed: Sign in to mark messages as read.'
            USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE(is_suspended, false) INTO v_is_suspended
    FROM public.profiles
    WHERE id = v_user_id;

    IF NOT FOUND OR v_is_suspended THEN
        RAISE EXCEPTION 'not_allowed: Suspended accounts cannot update read state.'
            USING ERRCODE = '42501';
    END IF;

    SELECT c.id, c.customer_id, c.professional_id,
           c.customer_last_read_seq, c.professional_last_read_seq, c.last_message_seq
    INTO v_conv
    FROM public.conversations c
    WHERE c.id = p_conversation_id
    FOR UPDATE;

    IF NOT FOUND OR (v_conv.customer_id <> v_user_id AND v_conv.professional_id <> v_user_id) THEN
        RAISE EXCEPTION 'not_participant: You are not a participant of this conversation.'
            USING ERRCODE = '42501';
    END IF;

    v_highest_seq := COALESCE(v_conv.last_message_seq, 0);
    v_clamped_seq := LEAST(GREATEST(COALESCE(p_up_to_seq, 0), 0), v_highest_seq);

    IF v_user_id = v_conv.customer_id THEN
        v_next_seq := GREATEST(v_conv.customer_last_read_seq, v_clamped_seq);
        IF v_next_seq IS DISTINCT FROM v_conv.customer_last_read_seq THEN
            UPDATE public.conversations
            SET customer_last_read_seq = v_next_seq
            WHERE id = p_conversation_id;
        END IF;
    ELSE
        v_next_seq := GREATEST(v_conv.professional_last_read_seq, v_clamped_seq);
        IF v_next_seq IS DISTINCT FROM v_conv.professional_last_read_seq THEN
            UPDATE public.conversations
            SET professional_last_read_seq = v_next_seq
            WHERE id = p_conversation_id;
        END IF;
    END IF;

    RETURN v_next_seq;
END;
$$;

COMMENT ON FUNCTION public.mark_conversation_read(uuid, bigint) IS
    'Monotonically advances the calling participant read marker without ever moving backwards or exceeding last_message_seq.';

REVOKE EXECUTE ON FUNCTION public.mark_conversation_read(uuid, bigint) FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_conversation_read(uuid, bigint) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_conversation_read(uuid, bigint) TO authenticated;

-- 7.5 toggle_reaction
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

    SELECT m.id, m.conversation_id, m.deleted_at, c.customer_id, c.professional_id
    INTO v_msg
    FROM public.messages m
    JOIN public.conversations c ON c.id = m.conversation_id
    WHERE m.id = p_message_id;

    IF NOT FOUND OR (v_msg.customer_id <> v_user_id AND v_msg.professional_id <> v_user_id) THEN
        RAISE EXCEPTION 'not_participant: You are not a participant of this conversation.'
            USING ERRCODE = '42501';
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
    'Toggles one of the six allowed emoji reactions on a message for a conversation participant.';

REVOKE EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.toggle_reaction(uuid, text) TO authenticated;

-- 7.6 my_conversations (SECURITY INVOKER so RLS applies)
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
    SELECT
        c.id,
        c.job_id,
        j.title AS job_title,
        j.status AS job_status,
        CASE
            WHEN c.customer_id = (SELECT auth.uid()) THEN c.professional_id
            ELSE c.customer_id
        END AS other_user_id,
        COALESCE(NULLIF(btrim(op.full_name), ''), 'User') AS other_user_name,
        c.last_message_seq,
        c.last_message_preview,
        c.last_message_at,
        c.last_message_sender_id,
        CASE
            WHEN c.customer_id = (SELECT auth.uid()) THEN c.customer_last_read_seq
            ELSE c.professional_last_read_seq
        END AS my_last_read_seq,
        CASE
            WHEN c.customer_id = (SELECT auth.uid()) THEN c.professional_last_read_seq
            ELSE c.customer_last_read_seq
        END AS other_last_read_seq,
        (
            SELECT count(*)::bigint
            FROM public.messages m
            WHERE m.conversation_id = c.id
              AND m.sender_id <> (SELECT auth.uid())
              AND m.deleted_at IS NULL
              AND m.seq > CASE
                  WHEN c.customer_id = (SELECT auth.uid()) THEN c.customer_last_read_seq
                  ELSE c.professional_last_read_seq
              END
        ) AS unread_count,
        c.created_at
    FROM public.conversations c
    JOIN public.jobs j ON j.id = c.job_id
    LEFT JOIN public.profiles op
        ON op.id = CASE
            WHEN c.customer_id = (SELECT auth.uid()) THEN c.professional_id
            ELSE c.customer_id
        END
    WHERE (c.customer_id = (SELECT auth.uid()) OR c.professional_id = (SELECT auth.uid()))
      AND (
          p_before_seq IS NULL
          OR COALESCE(c.last_message_seq, 0) < p_before_seq
      )
    ORDER BY c.last_message_seq DESC NULLS LAST, c.created_at DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
$$;

COMMENT ON FUNCTION public.my_conversations(int, bigint) IS
    'SECURITY INVOKER inbox query returning caller conversations ordered by last_message_seq DESC with unread counts and read markers.';

REVOKE EXECUTE ON FUNCTION public.my_conversations(int, bigint) FROM public;
REVOKE EXECUTE ON FUNCTION public.my_conversations(int, bigint) FROM anon;
GRANT EXECUTE ON FUNCTION public.my_conversations(int, bigint) TO authenticated;

-- 7.7 unread_message_count (SECURITY INVOKER so RLS applies)
CREATE OR REPLACE FUNCTION public.unread_message_count()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT COALESCE(sum(unread_cnt), 0)::bigint
    FROM (
        SELECT (
            SELECT count(*)::bigint
            FROM public.messages m
            WHERE m.conversation_id = c.id
              AND m.sender_id <> (SELECT auth.uid())
              AND m.deleted_at IS NULL
              AND m.seq > CASE
                  WHEN c.customer_id = (SELECT auth.uid()) THEN c.customer_last_read_seq
                  ELSE c.professional_last_read_seq
              END
        ) AS unread_cnt
        FROM public.conversations c
        WHERE c.customer_id = (SELECT auth.uid())
           OR c.professional_id = (SELECT auth.uid())
    ) counts;
$$;

COMMENT ON FUNCTION public.unread_message_count() IS
    'Returns the total unread message count across all conversations belonging to the authenticated caller.';

REVOKE EXECUTE ON FUNCTION public.unread_message_count() FROM public;
REVOKE EXECUTE ON FUNCTION public.unread_message_count() FROM anon;
GRANT EXECUTE ON FUNCTION public.unread_message_count() TO authenticated;

-- ------------------------------------------------------------------------------
-- 8. Realtime Broadcast Triggers (Private Topics chat:<uuid> & inbox:<uuid>)
-- ------------------------------------------------------------------------------

-- 8.1 Broadcast message inserts and updates to chat:<conversation_id>
--     and emit a compact inbox summary event to inbox:<recipient_id>
CREATE OR REPLACE FUNCTION public.trg_fn_messages_broadcast()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_cust_id uuid;
    v_pro_id uuid;
    v_recipient_id uuid;
BEGIN
    PERFORM realtime.broadcast_changes(
        'chat:' || NEW.conversation_id::text,
        TG_OP,
        TG_OP,
        TG_TABLE_NAME,
        TG_TABLE_SCHEMA,
        NEW,
        OLD
    );

    IF TG_OP = 'INSERT' THEN
        SELECT c.customer_id, c.professional_id
        INTO v_cust_id, v_pro_id
        FROM public.conversations c
        WHERE c.id = NEW.conversation_id;

        IF FOUND THEN
            v_recipient_id := CASE
                WHEN NEW.sender_id = v_cust_id THEN v_pro_id
                ELSE v_cust_id
            END;

            IF v_recipient_id IS NOT NULL THEN
                PERFORM realtime.send(
                    jsonb_build_object(
                        'conversation_id', NEW.conversation_id,
                        'message_id', NEW.id,
                        'sender_id', NEW.sender_id,
                        'preview', public.chat_make_preview(NEW.body, NEW.attachments, NEW.deleted_at),
                        'seq', NEW.seq,
                        'created_at', NEW.created_at
                    ),
                    'inbox_message',
                    'inbox:' || v_recipient_id::text,
                    true
                );
            END IF;
        END IF;
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_messages_broadcast ON public.messages;
CREATE TRIGGER trg_messages_broadcast
    AFTER INSERT OR UPDATE ON public.messages
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_messages_broadcast();

-- 8.2 Broadcast reaction changes to chat:<conversation_id>
CREATE OR REPLACE FUNCTION public.trg_fn_message_reactions_broadcast()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_message_id uuid;
    v_conversation_id uuid;
BEGIN
    v_message_id := COALESCE(NEW.message_id, OLD.message_id);

    SELECT m.conversation_id
    INTO v_conversation_id
    FROM public.messages m
    WHERE m.id = v_message_id;

    IF v_conversation_id IS NOT NULL THEN
        PERFORM realtime.send(
            jsonb_build_object(
                'op', TG_OP,
                'message_id', v_message_id,
                'user_id', COALESCE(NEW.user_id, OLD.user_id),
                'emoji', COALESCE(NEW.emoji, OLD.emoji)
            ),
            'reaction_changed',
            'chat:' || v_conversation_id::text,
            true
        );
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_reactions_broadcast ON public.message_reactions;
CREATE TRIGGER trg_message_reactions_broadcast
    AFTER INSERT OR DELETE ON public.message_reactions
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_message_reactions_broadcast();

-- 8.3 Broadcast read-marker updates to chat:<conversation_id>
CREATE OR REPLACE FUNCTION public.trg_fn_conversations_read_broadcast()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NEW.customer_last_read_seq IS DISTINCT FROM OLD.customer_last_read_seq THEN
        PERFORM realtime.send(
            jsonb_build_object(
                'user_id', NEW.customer_id,
                'last_read_seq', NEW.customer_last_read_seq
            ),
            'read_receipt',
            'chat:' || NEW.id::text,
            true
        );
    END IF;

    IF NEW.professional_last_read_seq IS DISTINCT FROM OLD.professional_last_read_seq THEN
        PERFORM realtime.send(
            jsonb_build_object(
                'user_id', NEW.professional_id,
                'last_read_seq', NEW.professional_last_read_seq
            ),
            'read_receipt',
            'chat:' || NEW.id::text,
            true
        );
    END IF;

    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_conversations_read_broadcast ON public.conversations;
CREATE TRIGGER trg_conversations_read_broadcast
    AFTER UPDATE ON public.conversations
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_fn_conversations_read_broadcast();

-- ------------------------------------------------------------------------------
-- 9. Row Level Security Policies on realtime.messages (Private Channels)
--    Note: Do NOT run ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
--    Supabase pre-enables RLS on realtime.messages and owns the table.
-- ------------------------------------------------------------------------------

DROP POLICY IF EXISTS "chat_realtime_select" ON realtime.messages;
CREATE POLICY "chat_realtime_select"
    ON realtime.messages
    FOR SELECT
    TO authenticated
    USING (
        (
            realtime.messages.extension IN ('broadcast', 'presence')
            AND public.chat_topic_conversation_id(realtime.topic()) IS NOT NULL
            AND public.chat_is_participant(
                public.chat_topic_conversation_id(realtime.topic()),
                (SELECT auth.uid())
            )
        )
        OR (
            realtime.messages.extension = 'broadcast'
            AND public.inbox_topic_user_id(realtime.topic()) IS NOT NULL
            AND public.inbox_topic_user_id(realtime.topic()) = (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS "chat_realtime_insert" ON realtime.messages;
CREATE POLICY "chat_realtime_insert"
    ON realtime.messages
    FOR INSERT
    TO authenticated
    WITH CHECK (
        realtime.messages.extension IN ('broadcast', 'presence')
        AND public.chat_topic_conversation_id(realtime.topic()) IS NOT NULL
        AND public.chat_is_participant(
            public.chat_topic_conversation_id(realtime.topic()),
            (SELECT auth.uid())
        )
    );

-- ------------------------------------------------------------------------------
-- 10. Private Storage Bucket & RLS Policies for Chat Attachments
-- ------------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'chat-attachments',
    'chat-attachments',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "chat_attachments_insert_participant" ON storage.objects;
CREATE POLICY "chat_attachments_insert_participant"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'chat-attachments'
        AND public.storage_chat_conversation_id(name) IS NOT NULL
        AND public.chat_is_participant(
            public.storage_chat_conversation_id(name),
            (SELECT auth.uid())
        )
    );

DROP POLICY IF EXISTS "chat_attachments_select_participant_or_disputed_admin" ON storage.objects;
CREATE POLICY "chat_attachments_select_participant_or_disputed_admin"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'chat-attachments'
        AND public.storage_chat_conversation_id(name) IS NOT NULL
        AND (
            public.chat_is_participant(
                public.storage_chat_conversation_id(name),
                (SELECT auth.uid())
            )
            OR public.chat_is_disputed_admin(
                public.storage_chat_conversation_id(name),
                (SELECT auth.uid())
            )
        )
    );

DROP POLICY IF EXISTS "chat_attachments_delete_uploader" ON storage.objects;
CREATE POLICY "chat_attachments_delete_uploader"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'chat-attachments'
        AND (
            owner_id = (SELECT auth.uid())::text
            OR owner = (SELECT auth.uid())
        )
    );
