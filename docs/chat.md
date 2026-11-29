# ProLink In-App Chat Architecture (`docs/chat.md`)

> **Privacy statement**: Messages are stored on ProLink servers. Admins can read them only if a job is disputed. ProLink chat is **not** end-to-end encrypted; access control relies on TLS in transit, Supabase Storage signed URLs, and PostgreSQL Row Level Security (RLS) at rest.

---

## 1. Phase 0 Inspection Summary

### Existing Database & Realtime State
- **Core tables** (`db/migrations/001_core_schema.sql`):
  - `public.conversations(id, job_id unique, customer_id, professional_id, created_at)` — created atomically when a customer accepts a professional's offer (either via `AdminRepository.AcceptOfferAsync` or the Supabase fallback `fallbackAcceptJobOffer`).
  - `public.messages(id, conversation_id, sender_id, body, created_at)` — originally `body` constrained to `1..2000` characters, no sequence cursor, no idempotency key, no attachments/edit/delete/reply columns.
  - `public.reports`, `public.notifications`, `public.contact_details`, `public.jobs`, `public.job_events`, `public.can_see_contact(uuid)`, and `public.can_see_job_location(uuid)`.
- **Existing policies**:
  - `messages_select_participants` (`006_admin_portal.sql`): participants can read messages in their conversations; admins can read messages **only** when the associated job has `status = 'Disputed'`.
  - `messages_insert_sender` (`003_rls.sql`) and `conversations_insert_customer` (`011_customer_job_mutations.sql`) allowed direct table inserts; migration `022_in_app_chat.sql` drops client write policies on `messages` and `conversations` so all chat mutations go exclusively through `SECURITY DEFINER` RPC functions.
- **Existing `supabase_realtime` publication** (`003_rls.sql`):
  - Currently includes `public.messages` and `public.notifications`.
  - `PortalViewerProvider` (`web/src/components/shell/shell-context.tsx`) subscribes to `public.notifications` via Postgres Changes on a **public** channel (`portal-notifications-${portal}-${userId}`).
  - **Operational constraint**: Keep Supabase Dashboard -> Realtime -> **"Private channels only"** set to **OFF** so existing notification subscriptions continue working alongside the chat module's private channels.

### Placeholders Replaced
1. `web/src/app/dashboard/messages/page.tsx` — replaced the `"In-app chat is not available yet"` notice and static accepted-jobs list with the shared `<ChatApp basePath="/dashboard/messages" />` workspace (plus `/dashboard/messages/[conversationId]`).
2. `web/src/app/pro/messages/page.tsx` — replaced the `"In-app chat is not available yet"` notice and static accepted-jobs list with `<ChatApp basePath="/pro/messages" />` (plus `/pro/messages/[conversationId]`).
3. `web/src/components/customer/job-detail-client.tsx` — replaced `"In-app chat is not available yet. Call the professional directly to coordinate arrival."` with a `"Message"` link button to `/dashboard/messages/<conversationId>` (hidden when no conversation exists).
4. `web/src/components/pro/pro-job-detail-client.tsx` — replaced `"In-app chat is not available yet. Call the customer directly."` with a `"Message"` link button to `/pro/messages/<conversationId>` (hidden when no conversation exists).
5. `web/src/components/ui/notification-row.tsx` — added `case "new_message"` rendering `"New message from {sender_name}"` and linking directly to `/dashboard/messages/<conversation_id>` or `/pro/messages/<conversation_id>`.

---

## 2. Realtime Transport, Topics & Security Policies

Chat uses **Supabase Realtime Private Channels** (`config: { private: true }`) fed by **Broadcast from the Database** (`realtime.broadcast_changes` and `realtime.send`), with **Presence** and **ephemeral Broadcast** for online status and typing indicators.

### Auth Handshake
- Before subscribing to any private channel, the client calls `await supabase.realtime.setAuth()` (using the active Supabase session JWT).
- A listener on `supabase.auth.onAuthStateChange` re-calls `supabase.realtime.setAuth(session.access_token)` whenever a token refreshes (`TOKEN_REFRESHED` / `SIGNED_IN`), and unsubscribes/cleans up channels on `SIGNED_OUT` or component unmount.

### Topics & Authorization (`realtime.messages` RLS)
| Topic Format | Access (`SELECT` / Receive) | Access (`INSERT` / Send) | Events Carried |
| :--- | :--- | :--- | :--- |
| `chat:<conversation_uuid>` | Caller is `customer_id` or `professional_id` of that conversation (non-suspended); `extension IN ('broadcast', 'presence')`. | Caller is `customer_id` or `professional_id` of that conversation (non-suspended); `extension IN ('broadcast', 'presence')`. | `INSERT` / `UPDATE` from `realtime.broadcast_changes` on `public.messages`; `reaction_changed` from `realtime.send` on `public.message_reactions`; `read_receipt` from `realtime.send` on `public.conversations`; ephemeral client `typing` broadcast & `presence` state. |
| `inbox:<user_uuid>` | Caller's `auth.uid() = <user_uuid>` and `extension = 'broadcast'`. | **Denied** (never allowed from clients; server triggers write via `realtime.send`). | `inbox_message` from `realtime.send` on `public.messages` INSERT for the recipient participant. |

- Safe topic parsing: SQL helpers `public.chat_topic_conversation_id(text)` and `public.inbox_topic_user_id(text)` validate exact prefixes and UUID regexes before casting, returning `NULL` on malformed topics so invalid topic strings are denied cleanly without throwing errors that could disrupt other Realtime channels.
- `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY` is **not** run in migrations (RLS is already enabled by Supabase and owned by the `supabase_realtime_admin` role).

### Storage Bucket (`chat-attachments`)
- Private bucket (`public = false`), `file_size_limit = 5242880` (5 MB), `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`.
- Object key convention: `<conversation_id>/<client_id>/<n>-<safe-name>`.
- `storage.objects` RLS policies:
  - `INSERT` and `SELECT`: allowed only for the conversation's two participants (derived safely from the first path segment via `public.storage_chat_conversation_id(name)`), plus `SELECT` for admins only when the job's status is `'Disputed'`.
  - `DELETE`: allowed only for `owner = (SELECT auth.uid())`.
  - `UPDATE`: denied (no policy).

---

## 3. End-to-End Flows

1. **Send (Optimistic + Idempotent)**:
   - Client generates `client_id = crypto.randomUUID()`, appends a local `sending` placeholder row in memory, and calls `send_message(p_conversation_id, p_client_id, p_body, p_reply_to, p_attachments)`.
   - On success, the server row replaces the placeholder (matched by `client_id`); the subsequent `INSERT` broadcast from `realtime.broadcast_changes` is deduplicated by `id` / `client_id`.
   - On transient failure, the client retries up to `3` times with exponential backoff (`1000ms * 2^attempt` with `±30%` jitter) reusing the **same** `client_id` so retries cannot create duplicate rows.
   - If the browser is offline, outgoing items remain queued in memory (never written to `localStorage` or `sessionStorage`), a `beforeunload` guard warns if unsent items remain, and queued items flush automatically on reconnect.
2. **Receive**:
   - Subscribed clients receive `broadcast` events (`INSERT`, `UPDATE`, `reaction_changed`, `read_receipt`) on `chat:<conversation_id>` and `inbox_message` on `inbox:<user_id>`, merging rows sorted strictly by logical `seq`.
3. **Catch-up After Gaps**:
   - On every channel `SUBSCRIBED` transition (initial join or reconnect), when `document.visibilityState` returns to `'visible'`, and on `window` `'online'`, the client queries `messages` with `seq > highestKnownSeq`, refreshes `message_reactions` and conversation read markers, and merges without duplicates.
4. **Typing & Presence**:
   - While typing in the composer, the client broadcasts an ephemeral `typing` event (`{ user_id, is_typing: true }`, never message text) throttled to at most once every `2.5s`, plus `{ is_typing: false }` on send or blur. Receivers display `"{Name} is typing..."` and expire it after `4s`.
   - Channel Presence tracks `{ user_id, active_at }` only while the tab is visible and the thread is open, driving the `"Active now"` header indicator.
5. **Read Receipts**:
   - When the thread is visible, focused, and the newest message is in view, the client calls `mark_conversation_read(p_conversation_id, newestSeq)` (debounced `500ms`). The database updates only the caller's marker monotonically (`GREATEST(current, LEAST(p_up_to_seq, last_message_seq))`), triggering a `read_receipt` broadcast. `"Seen"` appears under the sender's last message only when the other person's read marker is `>=` that message's `seq`.
6. **Image Attachments**:
   - Client validates MIME (`image/jpeg`, `image/png`, `image/webp`) and raw size (`<= 5 MB`), draws onto an HTML `<canvas>` capped at `1600px` on the longest side and re-encodes at quality `0.8` (which also strips EXIF metadata such as GPS coordinates), uploads to `chat-attachments/<conversation_id>/<client_id>/<n>-<safe-name>`, and then calls `send_message` with `{ path, name, mime, size, width, height }`.
   - If `send_message` fails, the client deletes the uploaded objects via `supabase.storage.from('chat-attachments').remove(...)` on a best-effort basis.
   - Displayed images use batch `createSignedUrls(paths, 3600)` stored in an in-memory cache refreshed before expiry, with `width`/`height` reserving layout space to prevent layout shift.

---

## 4. Database Functions & Exact Signatures (`022_in_app_chat.sql`)

| Function | Signature | Security | Purpose |
| :--- | :--- | :--- | :--- |
| `public.send_message` | `(p_conversation_id uuid, p_client_id uuid, p_body text, p_reply_to uuid DEFAULT NULL, p_attachments jsonb DEFAULT '[]'::jsonb) RETURNS jsonb` | `SECURITY DEFINER`, `SET search_path = ''` | Idempotent send with participant, job-status, attachment-storage, and rate-limit checks (`20/min`, `300/hr`); updates conversation summary and throttled `new_message` notification. |
| `public.edit_message` | `(p_message_id uuid, p_body text) RETURNS jsonb` | `SECURITY DEFINER`, `SET search_path = ''` | Edits caller's own non-deleted message within 15 minutes when job is not `Disputed`; refreshes preview if last message. |
| `public.delete_message` | `(p_message_id uuid) RETURNS jsonb` | `SECURITY DEFINER`, `SET search_path = ''` | Soft-deletes caller's own message when job is not `Disputed` (clears `body`, `attachments`, removes reactions, refreshes preview). |
| `public.mark_conversation_read` | `(p_conversation_id uuid, p_up_to_seq bigint) RETURNS bigint` | `SECURITY DEFINER`, `SET search_path = ''` | Monotonically advances caller's read marker up to `conversations.last_message_seq`. |
| `public.toggle_reaction` | `(p_message_id uuid, p_emoji text) RETURNS jsonb` | `SECURITY DEFINER`, `SET search_path = ''` | Toggles one of the 6 allowed emoji reactions for a participant on a non-deleted message. |
| `public.my_conversations` | `(p_limit int DEFAULT 30, p_before_seq bigint DEFAULT NULL) RETURNS TABLE(...)` | `SECURITY INVOKER`, `STABLE`, `SET search_path = ''` | Lists caller's conversations ordered by `last_message_seq DESC NULLS LAST, created_at DESC` with job info, counterpart name, read markers, and unread count. |
| `public.unread_message_count` | `() RETURNS bigint` | `SECURITY INVOKER`, `STABLE`, `SET search_path = ''` | Returns total unread message count across all of the caller's conversations. |
| `public.chat_make_preview` | `(p_body text, p_attachments jsonb, p_deleted_at timestamptz) RETURNS text` | `IMMUTABLE` | Formats the 80-character collapsed preview (`""` if deleted, `"Photo"` / `"N photos"` for image-only). |
| `public.chat_is_participant` | `(p_conversation_id uuid, p_user_id uuid) RETURNS boolean` | `STABLE`, `SECURITY DEFINER`, `SET search_path = ''` | Checks conversation participation and `profiles.is_suspended = false`. |
| `public.chat_topic_conversation_id` | `(p_topic text) RETURNS uuid` | `IMMUTABLE` | Safely extracts UUID from `chat:<uuid>`, returning `NULL` on malformed strings. |
| `public.inbox_topic_user_id` | `(p_topic text) RETURNS uuid` | `IMMUTABLE` | Safely extracts UUID from `inbox:<uuid>`, returning `NULL` on malformed strings. |
| `public.storage_chat_conversation_id` | `(p_object_name text) RETURNS uuid` | `IMMUTABLE` | Safely extracts UUID from `<conversation_uuid>/...`, returning `NULL` on malformed paths. |

---

## 5. Configuration Constants & Limits (`web/src/lib/chat/config.ts`)

| Constant | Value | Enforced By |
| :--- | :--- | :--- |
| Page size | `30` messages / `30` conversations | Client & `my_conversations` |
| Max body length | `2000` characters | DB `CHECK` & `send_message` / `edit_message` + UI |
| Max attachments per message | `3` | DB `CHECK` & `send_message` + UI |
| Max image file size | `5 MB` (`5242880` bytes) | Storage bucket & `send_message` + UI |
| Image compression target | `1600px` longest side, JPEG/WebP quality `0.8` | Client `<canvas>` pre-upload |
| Edit window | `15 minutes` | DB `edit_message` (UI shows/hides affordance) |
| Rate limit | `20 / minute` and `300 / hour` per user | DB `send_message` |
| Notification cooldown | `10 minutes` per conversation when unread exists | DB `send_message` |
| Typing send throttle / display expiry | `2.5s` throttle / `4s` expiry | Client `useThread` |
| Retry attempts & backoff | `3` attempts, `1s` base, exponential with `±30%` jitter | Client `useThread` |
| Signed URL TTL | `3600s` (1 hour) with in-memory refresh buffer | Client `attachments.ts` |
| Read receipt debounce | `500ms` | Client `useThread` |
| Message grouping window | `5 minutes` (same sender) | Client `message-list.tsx` |
| Allowed reactions | `👍`, `❤️`, `😂`, `😮`, `🙏`, `✅` | DB `CHECK` & `toggle_reaction` + `emoji.ts` |

---

## 6. Networking Concept to Where It Appears in Chat

| Networking Concept | Where It Appears in ProLink Chat |
| :--- | :--- |
| **WebSocket transport and pub/sub topics** | Single persistent `wss://` connection managed by `supabase-js` Realtime multiplexing private pub/sub topics `chat:<conversation_uuid>` and `inbox:<user_uuid>`. |
| **Channel authorization with Row Level Security** | `supabase.realtime.setAuth()` attaches the user's JWT to the WebSocket session; Supabase Realtime evaluates PostgreSQL RLS policies on `realtime.messages` (`realtime.topic()` + `extension`) on join and publish. |
| **Reconnect with exponential backoff and jitter** | Both the underlying Realtime socket (`reconnectAfterMs`) and client `send_message` retry loop (`1s * 2^attempt` with `±30%` random jitter up to 3 retries) avoid synchronized thundering-herd retries. |
| **Heartbeat (library, shown in Wireshark)** | `realtime-js` sends periodic Phoenix heartbeat frames (default every `25s`) over the WebSocket (`websocket.opcode == 0x1` JSON heartbeat / RFC 6455 control frames) to detect half-open TCP connections and refresh JWT auth. |
| **At-least-once delivery with idempotent sends (`client_id`)** | Client generates a `client_id` UUID before sending; retries reuse the same `client_id`, and `UNIQUE (conversation_id, client_id)` in `send_message` returns the existing row instead of creating duplicates. |
| **Logical ordering with `seq` instead of clocks** | Every message receives a monotonic `bigint GENERATED ALWAYS AS IDENTITY` sequence (`seq`). Thread sorting, keyset pagination, catch-up (`seq > lastSeq`), and read markers (`*_last_read_seq`) rely on `seq` rather than skewed client/server wall clocks. |
| **Catch-up after a gap** | On WebSocket `(re)subscribe`, tab focus (`visibilitychange`), and browser `online` events, the client fetches `seq > highestSeq` plus refreshed reactions/read markers so missed events during disconnects are recovered cleanly. |
| **Ephemeral broadcast and presence versus persisted data** | Typing indicators (ephemeral Broadcast) and `"Active now"` (Presence CRDT state) travel only over the WebSocket and are never written to PostgreSQL; messages, reactions, and read markers persist in PostgreSQL first and broadcast via WAL/triggers. |
| **Throttling and rate limiting** | Client throttles `typing` broadcasts (`2.5s`) and `mark_conversation_read` (`500ms`); the database enforces a strict per-user sliding window of `20` messages/minute and `300` messages/hour in `send_message`. |
| **Payload size limits and image compression (bandwidth)** | Body capped at `2000` chars, attachments capped at `3` images / `5 MB` raw, and client `<canvas>` resizing (`<= 1600px` at quality `0.8`) cuts payload bytes dramatically (e.g. `1.8 MB` photo -> `~240 KB`) while stripping EXIF GPS data. |
| **Polling versus push comparison** | Optional dev-only Diagnostics panel (`NEXT_PUBLIC_CHAT_DIAGNOSTICS=1`) switches between Realtime WebSocket push and a `3s` HTTP polling loop, measuring request counts, decoded byte sizes, and delivery latency side-by-side for Wireshark and viva analysis. |

---

## 7. What We Deliberately Did Not Build and Why

- **No custom C# WebSocket server or DSA structures in `api/`**: Routing chat through the C# backend would couple message delivery to Render cold starts (up to 60 seconds) and duplicate connection state. Direct Supabase RPCs + Realtime Broadcast keep messaging independent and responsive while keeping `api/` focused on marketplace state transitions, matching, and admin engine operations.
- **No Python ML (`insight/`) integration in chat**: We did not add automated toxicity classifiers, spam scoring, smart-reply generation, or sentiment models to chat. A small two-person job coordination chat benefits more from deterministic rate limits (`20/min`, `300/hr`), explicit user reporting (`public.reports`), and admin dispute inspection than opaque ML moderation.
- **No end-to-end encryption (E2EE)**: Administrators must be able to review chat transcripts when a job enters `Disputed` status. Storing plaintext under strict RLS policies lets admins inspect only disputed conversations while keeping every other conversation inaccessible to admins and third parties.
- **No threads, groups, voice/video calls, or non-image files**: Each conversation is strictly 1-to-1 per accepted job, with phone coordination via `tel:` links and compressed JPEG/PNG/WebP photos only.
