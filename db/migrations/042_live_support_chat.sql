-- Migration: 042_live_support_chat.sql
-- Purpose: Add real-time in-app support threads and messages between authenticated
--          customers/professionals and platform administrators, preserving resolved
--          history in the Admin Panel even after users dismiss it from their view.
-- Run order: 42 (run after 041_insights_anomalies_and_segments.sql)

-- 1. Table: public.support_threads
CREATE TABLE IF NOT EXISTS public.support_threads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    portal text NOT NULL CHECK (portal IN ('customer', 'professional')),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    user_hidden_at timestamptz NULL,
    resolved_at timestamptz NULL,
    resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    resolved_by_role text NULL CHECK (resolved_by_role IN ('user', 'admin')),
    user_last_read_at timestamptz NOT NULL DEFAULT now(),
    admin_last_read_at timestamptz NULL,
    last_message_at timestamptz NOT NULL DEFAULT now(),
    last_message_preview text NULL,
    last_message_sender_role text NULL CHECK (last_message_sender_role IN ('user', 'admin')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_threads_active_user
    ON public.support_threads (user_id)
    WHERE status = 'open' AND user_hidden_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_support_threads_status_last_msg
    ON public.support_threads (status, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_threads_user_visible
    ON public.support_threads (user_id, last_message_at DESC)
    WHERE user_hidden_at IS NULL;

-- 2. Table: public.support_messages
CREATE TABLE IF NOT EXISTS public.support_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    thread_id uuid NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
    sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_role text NOT NULL CHECK (sender_role IN ('user', 'admin')),
    kind text NOT NULL DEFAULT 'message',
    reply_to_message_id uuid NULL REFERENCES public.support_messages(id) ON DELETE SET NULL,
    body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
    edited_at timestamptz NULL,
    deleted_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.support_messages
    ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'message';

ALTER TABLE public.support_messages
    ADD COLUMN IF NOT EXISTS reply_to_message_id uuid NULL REFERENCES public.support_messages(id) ON DELETE SET NULL;

ALTER TABLE public.support_messages
    ADD COLUMN IF NOT EXISTS edited_at timestamptz NULL;

ALTER TABLE public.support_messages
    ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

DO $$
DECLARE
    v_con_name text;
BEGIN
    FOR v_con_name IN
        SELECT c.conname
        FROM pg_constraint AS c
        JOIN pg_class AS rel ON rel.oid = c.conrelid
        JOIN pg_namespace AS nsp ON nsp.oid = rel.relnamespace
        WHERE nsp.nspname = 'public'
          AND rel.relname = 'support_messages'
          AND c.contype = 'c'
          AND pg_get_constraintdef(c.oid) ILIKE '%kind%'
    LOOP
        EXECUTE format('ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS %I', v_con_name);
    END LOOP;

    ALTER TABLE public.support_messages
        ADD CONSTRAINT chk_support_messages_kind
        CHECK (kind IN ('message', 'resolution_prompt', 'resolution_continued'));
END
$$;

CREATE INDEX IF NOT EXISTS idx_support_messages_thread_created
    ON public.support_messages (thread_id, created_at ASC);

-- 3. Row-Level Security (all mutations routed through SECURITY DEFINER RPCs)
ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS support_threads_select_owner ON public.support_threads;
CREATE POLICY support_threads_select_owner
    ON public.support_threads
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()) AND user_hidden_at IS NULL);

DROP POLICY IF EXISTS support_threads_select_admin ON public.support_threads;
CREATE POLICY support_threads_select_admin
    ON public.support_threads
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS support_messages_select_owner ON public.support_messages;
CREATE POLICY support_messages_select_owner
    ON public.support_messages
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.support_threads t
            WHERE t.id = support_messages.thread_id
              AND t.user_id = (SELECT auth.uid())
              AND t.user_hidden_at IS NULL
        )
    );

DROP POLICY IF EXISTS support_messages_select_admin ON public.support_messages;
CREATE POLICY support_messages_select_admin
    ON public.support_messages
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_admin()));

-- 4. Realtime Publication
ALTER TABLE public.support_threads REPLICA IDENTITY FULL;
ALTER TABLE public.support_messages REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'support_threads'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.support_threads;
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = 'support_messages'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.support_messages;
        END IF;
    END IF;
END
$$;

-- 5. RPCs
DROP FUNCTION IF EXISTS public.send_support_message(text, text);

CREATE OR REPLACE FUNCTION public.send_support_message(
    p_body text,
    p_portal text,
    p_reply_to_message_id uuid DEFAULT NULL
)
RETURNS TABLE (
    thread_id uuid,
    message_id uuid,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_is_suspended boolean;
    v_portal text;
    v_clean_body text;
    v_thread_id uuid;
    v_reply_to_id uuid;
    v_message_id uuid;
    v_created_at timestamptz;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    SELECT p.is_suspended
    INTO v_is_suspended
    FROM public.profiles AS p
    WHERE p.id = v_uid;

    IF NOT FOUND OR COALESCE(v_is_suspended, false) THEN
        RAISE EXCEPTION 'Account is not permitted to send support messages.'
            USING ERRCODE = '42501';
    END IF;

    v_portal := lower(trim(COALESCE(p_portal, '')));
    IF v_portal NOT IN ('customer', 'professional') THEN
        RAISE EXCEPTION 'Invalid support portal.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_body := trim(COALESCE(p_body, ''));
    IF char_length(v_clean_body) < 1 OR char_length(v_clean_body) > 2000 THEN
        RAISE EXCEPTION 'Message must be between 1 and 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT t.id
    INTO v_thread_id
    FROM public.support_threads AS t
    WHERE t.user_id = v_uid
      AND t.user_hidden_at IS NULL
    ORDER BY t.last_message_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_thread_id IS NULL THEN
        BEGIN
            INSERT INTO public.support_threads AS st (
                user_id,
                portal,
                status,
                user_last_read_at,
                last_message_at,
                last_message_preview,
                last_message_sender_role,
                created_at,
                updated_at
            )
            VALUES (
                v_uid,
                v_portal,
                'open',
                v_now,
                v_now,
                left(v_clean_body, 140),
                'user',
                v_now,
                v_now
            )
            RETURNING st.id INTO v_thread_id;
        EXCEPTION
            WHEN unique_violation THEN
                SELECT t.id
                INTO v_thread_id
                FROM public.support_threads AS t
                WHERE t.user_id = v_uid
                  AND t.status = 'open'
                  AND t.user_hidden_at IS NULL
                LIMIT 1
                FOR UPDATE;
        END;
    ELSE
        UPDATE public.support_messages AS sm
        SET kind = 'resolution_continued'
        WHERE sm.thread_id = v_thread_id
          AND sm.kind = 'resolution_prompt';
    END IF;

    IF p_reply_to_message_id IS NOT NULL THEN
        SELECT sm.id
        INTO v_reply_to_id
        FROM public.support_messages AS sm
        WHERE sm.id = p_reply_to_message_id
          AND sm.thread_id = v_thread_id
          AND sm.kind = 'message'
          AND sm.deleted_at IS NULL;
    END IF;

    INSERT INTO public.support_messages AS sm (
        thread_id,
        sender_id,
        sender_role,
        kind,
        reply_to_message_id,
        body,
        created_at
    )
    VALUES (
        v_thread_id,
        v_uid,
        'user',
        'message',
        v_reply_to_id,
        v_clean_body,
        v_now
    )
    RETURNING sm.id, sm.created_at
    INTO v_message_id, v_created_at;

    UPDATE public.support_threads AS st
    SET portal = v_portal,
        status = 'open',
        resolved_at = NULL,
        resolved_by = NULL,
        resolved_by_role = NULL,
        last_message_at = v_created_at,
        last_message_preview = left(v_clean_body, 140),
        last_message_sender_role = 'user',
        user_last_read_at = v_created_at,
        updated_at = v_created_at
    WHERE st.id = v_thread_id;

    RETURN QUERY SELECT v_thread_id, v_message_id, v_created_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_support_message(text, text, uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.send_support_message(text, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.send_support_message(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.resolve_support_thread(
    p_thread_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_thread record;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_thread_id IS NULL THEN
        RAISE EXCEPTION 'Support thread ID is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, user_id, status, user_hidden_at, resolved_at, resolved_by, resolved_by_role
    INTO v_thread
    FROM public.support_threads
    WHERE id = p_thread_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Support thread not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_thread.user_id = v_uid THEN
        UPDATE public.support_threads
        SET status = 'resolved',
            resolved_at = COALESCE(v_thread.resolved_at, v_now),
            resolved_by = COALESCE(v_thread.resolved_by, v_uid),
            resolved_by_role = COALESCE(v_thread.resolved_by_role, 'user'),
            user_hidden_at = v_now,
            user_last_read_at = v_now,
            updated_at = v_now
        WHERE id = p_thread_id;
    ELSIF (SELECT public.is_admin()) THEN
        IF v_thread.status <> 'open' OR v_thread.user_hidden_at IS NOT NULL THEN
            RAISE EXCEPTION 'This conversation is already resolved.'
                USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.support_messages (
            thread_id,
            sender_id,
            sender_role,
            kind,
            body,
            created_at
        )
        VALUES (
            p_thread_id,
            v_uid,
            'admin',
            'resolution_prompt',
            'Our support team has marked this issue as resolved. If your issue is resolved, please click the button below, or continue chatting if you still need help.',
            v_now
        );

        UPDATE public.support_threads
        SET status = 'resolved',
            resolved_at = v_now,
            resolved_by = v_uid,
            resolved_by_role = 'admin',
            admin_last_read_at = v_now,
            last_message_at = v_now,
            last_message_preview = 'Marked resolved — awaiting user confirmation',
            last_message_sender_role = 'admin',
            updated_at = v_now
        WHERE id = p_thread_id;

        PERFORM public.log_admin_action(
            'support_thread_resolved',
            'support_thread',
            p_thread_id::text,
            jsonb_build_object('user_id', v_thread.user_id)
        );
    ELSE
        RAISE EXCEPTION 'Unauthorized to resolve this support conversation.'
            USING ERRCODE = '42501';
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resolve_support_thread(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.resolve_support_thread(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.resolve_support_thread(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reopen_support_thread(
    p_thread_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_thread_id IS NULL THEN
        RAISE EXCEPTION 'Support thread ID is required.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.support_threads AS st
    SET status = 'open',
        resolved_at = NULL,
        resolved_by = NULL,
        resolved_by_role = NULL,
        last_message_preview = 'Chat continued by user',
        last_message_sender_role = 'user',
        user_last_read_at = v_now,
        updated_at = v_now
    WHERE st.id = p_thread_id
      AND st.user_id = v_uid
      AND st.user_hidden_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Support thread not found.'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.support_messages AS sm
    SET kind = 'resolution_continued'
    WHERE sm.thread_id = p_thread_id
      AND sm.kind = 'resolution_prompt';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reopen_support_thread(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.reopen_support_thread(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.reopen_support_thread(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_undo_resolve_support_thread(
    p_thread_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_thread record;
    v_latest record;
    v_now timestamptz := now();
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can undo resolution.'
            USING ERRCODE = '42501';
    END IF;

    IF p_thread_id IS NULL THEN
        RAISE EXCEPTION 'Support thread ID is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, user_id, status, user_hidden_at, created_at
    INTO v_thread
    FROM public.support_threads
    WHERE id = p_thread_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Support thread not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_thread.status <> 'resolved' THEN
        RAISE EXCEPTION 'This conversation is already open.'
            USING ERRCODE = '22023';
    END IF;

    IF v_thread.user_hidden_at IS NOT NULL THEN
        RAISE EXCEPTION 'Cannot undo: the user has already confirmed and cleared this conversation.'
            USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.support_messages
    WHERE id = (
        SELECT sm.id
        FROM public.support_messages AS sm
        WHERE sm.thread_id = p_thread_id
          AND sm.kind = 'resolution_prompt'
        ORDER BY sm.created_at DESC
        LIMIT 1
    );

    SELECT sm.created_at, left(sm.body, 140) AS preview, sm.sender_role
    INTO v_latest
    FROM public.support_messages AS sm
    WHERE sm.thread_id = p_thread_id
    ORDER BY sm.created_at DESC
    LIMIT 1;

    UPDATE public.support_threads
    SET status = 'open',
        resolved_at = NULL,
        resolved_by = NULL,
        resolved_by_role = NULL,
        last_message_at = COALESCE(v_latest.created_at, v_thread.created_at),
        last_message_preview = v_latest.preview,
        last_message_sender_role = v_latest.sender_role,
        updated_at = v_now
    WHERE id = p_thread_id;

    PERFORM public.log_admin_action(
        'support_thread_resolve_undone',
        'support_thread',
        p_thread_id::text,
        jsonb_build_object('user_id', v_thread.user_id)
    );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_undo_resolve_support_thread(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_undo_resolve_support_thread(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_undo_resolve_support_thread(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_support_thread_read(
    p_thread_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL OR p_thread_id IS NULL THEN
        RETURN;
    END IF;

    UPDATE public.support_threads
    SET user_last_read_at = v_now
    WHERE id = p_thread_id
      AND user_id = v_uid
      AND user_hidden_at IS NULL;

    IF FOUND THEN
        RETURN;
    END IF;

    IF (SELECT public.is_admin()) THEN
        UPDATE public.support_threads
        SET admin_last_read_at = v_now
        WHERE id = p_thread_id;
    END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.mark_support_thread_read(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.mark_support_thread_read(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.mark_support_thread_read(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.admin_reply_support_message(uuid, text);

CREATE OR REPLACE FUNCTION public.admin_reply_support_message(
    p_thread_id uuid,
    p_body text,
    p_reply_to_message_id uuid DEFAULT NULL
)
RETURNS TABLE (
    message_id uuid,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_admin_id uuid;
    v_clean_body text;
    v_thread record;
    v_reply_to_id uuid;
    v_message_id uuid;
    v_created_at timestamptz;
    v_now timestamptz := now();
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can reply to support conversations.'
            USING ERRCODE = '42501';
    END IF;

    v_admin_id := (SELECT auth.uid());
    v_clean_body := trim(COALESCE(p_body, ''));

    IF p_thread_id IS NULL THEN
        RAISE EXCEPTION 'Support thread ID is required.'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_clean_body) < 1 OR char_length(v_clean_body) > 2000 THEN
        RAISE EXCEPTION 'Reply must be between 1 and 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id, status, user_hidden_at
    INTO v_thread
    FROM public.support_threads
    WHERE id = p_thread_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Support thread not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_thread.status <> 'open' OR v_thread.user_hidden_at IS NOT NULL THEN
        RAISE EXCEPTION 'This conversation is already resolved.'
            USING ERRCODE = '22023';
    END IF;

    IF p_reply_to_message_id IS NOT NULL THEN
        SELECT sm.id
        INTO v_reply_to_id
        FROM public.support_messages AS sm
        WHERE sm.id = p_reply_to_message_id
          AND sm.thread_id = p_thread_id
          AND sm.kind = 'message'
          AND sm.deleted_at IS NULL;
    END IF;

    INSERT INTO public.support_messages AS sm (
        thread_id,
        sender_id,
        sender_role,
        kind,
        reply_to_message_id,
        body,
        created_at
    )
    VALUES (
        p_thread_id,
        v_admin_id,
        'admin',
        'message',
        v_reply_to_id,
        v_clean_body,
        v_now
    )
    RETURNING sm.id, sm.created_at
    INTO v_message_id, v_created_at;

    UPDATE public.support_threads
    SET last_message_at = v_created_at,
        last_message_preview = left(v_clean_body, 140),
        last_message_sender_role = 'admin',
        admin_last_read_at = v_created_at,
        updated_at = v_created_at
    WHERE id = p_thread_id;

    RETURN QUERY SELECT v_message_id, v_created_at;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_reply_support_message(uuid, text, uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_reply_support_message(uuid, text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_reply_support_message(uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.edit_support_message(
    p_message_id uuid,
    p_body text
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_clean_body text;
    v_msg record;
    v_latest_id uuid;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_message_id IS NULL THEN
        RAISE EXCEPTION 'Message ID is required.'
            USING ERRCODE = '22023';
    END IF;

    v_clean_body := trim(COALESCE(p_body, ''));
    IF char_length(v_clean_body) < 1 OR char_length(v_clean_body) > 2000 THEN
        RAISE EXCEPTION 'Message must be between 1 and 2000 characters.'
            USING ERRCODE = '22023';
    END IF;

    SELECT
        sm.id,
        sm.thread_id,
        sm.sender_id,
        sm.sender_role,
        sm.kind,
        sm.deleted_at,
        t.user_id AS thread_user_id,
        t.status AS thread_status,
        t.user_hidden_at
    INTO v_msg
    FROM public.support_messages AS sm
    JOIN public.support_threads AS t ON t.id = sm.thread_id
    WHERE sm.id = p_message_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Message not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_msg.kind <> 'message' OR v_msg.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'This message cannot be edited.'
            USING ERRCODE = '22023';
    END IF;

    IF v_msg.sender_id <> v_uid OR v_msg.user_hidden_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unauthorized to edit this message.'
            USING ERRCODE = '42501';
    END IF;

    IF v_msg.sender_role = 'user' THEN
        IF v_msg.thread_user_id <> v_uid THEN
            RAISE EXCEPTION 'Unauthorized to edit this message.'
                USING ERRCODE = '42501';
        END IF;
    ELSIF NOT (SELECT public.is_admin()) OR v_msg.thread_status <> 'open' THEN
        RAISE EXCEPTION 'Unauthorized to edit this message.'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.support_messages
    SET body = v_clean_body,
        edited_at = v_now
    WHERE id = p_message_id;

    SELECT sm.id
    INTO v_latest_id
    FROM public.support_messages AS sm
    WHERE sm.thread_id = v_msg.thread_id
    ORDER BY sm.created_at DESC
    LIMIT 1;

    IF v_latest_id = p_message_id THEN
        UPDATE public.support_threads
        SET last_message_preview = left(v_clean_body, 140),
            updated_at = v_now
        WHERE id = v_msg.thread_id;
    END IF;

    RETURN v_now;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.edit_support_message(uuid, text) FROM public;
REVOKE EXECUTE ON FUNCTION public.edit_support_message(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.edit_support_message(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_support_message(
    p_message_id uuid
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
    v_msg record;
    v_latest_id uuid;
    v_now timestamptz := now();
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required.'
            USING ERRCODE = '42501';
    END IF;

    IF p_message_id IS NULL THEN
        RAISE EXCEPTION 'Message ID is required.'
            USING ERRCODE = '22023';
    END IF;

    SELECT
        sm.id,
        sm.thread_id,
        sm.sender_id,
        sm.sender_role,
        sm.kind,
        sm.deleted_at,
        t.user_id AS thread_user_id,
        t.status AS thread_status,
        t.user_hidden_at
    INTO v_msg
    FROM public.support_messages AS sm
    JOIN public.support_threads AS t ON t.id = sm.thread_id
    WHERE sm.id = p_message_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Message not found.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_msg.kind <> 'message' OR v_msg.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'This message cannot be deleted.'
            USING ERRCODE = '22023';
    END IF;

    IF v_msg.sender_id <> v_uid OR v_msg.user_hidden_at IS NOT NULL THEN
        RAISE EXCEPTION 'Unauthorized to delete this message.'
            USING ERRCODE = '42501';
    END IF;

    IF v_msg.sender_role = 'user' THEN
        IF v_msg.thread_user_id <> v_uid THEN
            RAISE EXCEPTION 'Unauthorized to delete this message.'
                USING ERRCODE = '42501';
        END IF;
    ELSIF NOT (SELECT public.is_admin()) OR v_msg.thread_status <> 'open' THEN
        RAISE EXCEPTION 'Unauthorized to delete this message.'
            USING ERRCODE = '42501';
    END IF;

    UPDATE public.support_messages
    SET body = 'This message was deleted',
        deleted_at = v_now
    WHERE id = p_message_id;

    SELECT sm.id
    INTO v_latest_id
    FROM public.support_messages AS sm
    WHERE sm.thread_id = v_msg.thread_id
    ORDER BY sm.created_at DESC
    LIMIT 1;

    IF v_latest_id = p_message_id THEN
        UPDATE public.support_threads
        SET last_message_preview = 'This message was deleted',
            updated_at = v_now
        WHERE id = v_msg.thread_id;
    END IF;

    RETURN v_now;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.delete_support_message(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.delete_support_message(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_support_message(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_support_threads(
    p_status text DEFAULT 'all'
)
RETURNS TABLE (
    id uuid,
    user_id uuid,
    user_name text,
    user_email text,
    portal text,
    status text,
    user_hidden_at timestamptz,
    resolved_at timestamptz,
    resolved_by_role text,
    last_message_at timestamptz,
    last_message_preview text,
    last_message_sender_role text,
    unread_count integer,
    message_count integer,
    created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_status text := lower(trim(COALESCE(p_status, 'all')));
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RAISE EXCEPTION 'Unauthorized: Only platform administrators can view support conversations.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        t.id,
        t.user_id,
        COALESCE(NULLIF(trim(p.full_name), ''), u.email::text, 'User')::text AS user_name,
        COALESCE(u.email::text, '')::text AS user_email,
        t.portal,
        t.status,
        t.user_hidden_at,
        t.resolved_at,
        t.resolved_by_role,
        t.last_message_at,
        t.last_message_preview,
        t.last_message_sender_role,
        COALESCE((
            SELECT COUNT(*)::integer
            FROM public.support_messages AS m
            WHERE m.thread_id = t.id
              AND m.sender_role = 'user'
              AND m.deleted_at IS NULL
              AND (t.admin_last_read_at IS NULL OR m.created_at > t.admin_last_read_at)
        ), 0) AS unread_count,
        COALESCE((
            SELECT COUNT(*)::integer
            FROM public.support_messages AS m
            WHERE m.thread_id = t.id
        ), 0) AS message_count,
        t.created_at
    FROM public.support_threads AS t
    LEFT JOIN public.profiles AS p ON p.id = t.user_id
    LEFT JOIN auth.users AS u ON u.id = t.user_id
    WHERE v_status = 'all' OR t.status = v_status
    ORDER BY (CASE WHEN t.status = 'open' THEN 0 ELSE 1 END) ASC, t.last_message_at DESC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_list_support_threads(text) FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_list_support_threads(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_support_threads(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_unread_support_count()
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT (SELECT public.is_admin()) THEN
        RETURN 0;
    END IF;

    RETURN COALESCE((
        SELECT COUNT(*)::integer
        FROM public.support_messages AS m
        JOIN public.support_threads AS t ON t.id = m.thread_id
        WHERE t.status = 'open'
          AND m.sender_role = 'user'
          AND m.deleted_at IS NULL
          AND (t.admin_last_read_at IS NULL OR m.created_at > t.admin_last_read_at)
    ), 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_unread_support_count() FROM public;
REVOKE EXECUTE ON FUNCTION public.admin_unread_support_count() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_unread_support_count() TO authenticated;

CREATE OR REPLACE FUNCTION public.user_unread_support_count()
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_uid uuid;
BEGIN
    v_uid := (SELECT auth.uid());
    IF v_uid IS NULL THEN
        RETURN 0;
    END IF;

    RETURN COALESCE((
        SELECT COUNT(*)::integer
        FROM public.support_messages AS m
        JOIN public.support_threads AS t ON t.id = m.thread_id
        WHERE t.user_id = v_uid
          AND t.user_hidden_at IS NULL
          AND m.sender_role = 'admin'
          AND m.deleted_at IS NULL
          AND m.kind IN ('message', 'resolution_prompt')
          AND m.created_at > t.user_last_read_at
    ), 0);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.user_unread_support_count() FROM public;
REVOKE EXECUTE ON FUNCTION public.user_unread_support_count() FROM anon;
GRANT EXECUTE ON FUNCTION public.user_unread_support_count() TO authenticated;
