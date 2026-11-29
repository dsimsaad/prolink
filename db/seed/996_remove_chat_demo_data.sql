-- ==============================================================================
-- CLEANUP: REMOVE IN-APP CHAT DEMO DATA
-- Purpose: Removes only the demo messages (and cascaded reactions) created by
--          db/seed/005_chat_demo_data.sql and refreshes conversation summaries.
-- DRAFT FOR HUMAN REVIEW BEFORE RUNNING
-- ==============================================================================

BEGIN;

DELETE FROM public.messages
WHERE id::text LIKE 'c5100000-0000-4000-8000-%';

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
    last_message_preview = lm.preview,
    customer_last_read_seq = LEAST(c.customer_last_read_seq, COALESCE(lm.seq, 0)),
    professional_last_read_seq = LEAST(c.professional_last_read_seq, COALESCE(lm.seq, 0))
FROM latest_messages lm
WHERE c.id = lm.conversation_id;

UPDATE public.conversations c
SET last_message_seq = NULL,
    last_message_at = NULL,
    last_message_sender_id = NULL,
    last_message_preview = NULL,
    customer_last_read_seq = 0,
    professional_last_read_seq = 0
WHERE NOT EXISTS (
    SELECT 1 FROM public.messages m WHERE m.conversation_id = c.id
);

COMMIT;
