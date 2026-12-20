"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import { fetchClientAreas } from "@/lib/reference/reference-client";
import {
  CHAT_ALLOWED_AUDIO_TYPES,
  CHAT_ALLOWED_IMAGE_TYPES,
  CHAT_CLOSED_STATUSES,
  CHAT_DIAGNOSTICS_POLL_INTERVAL_MS,
  CHAT_DIAGNOSTICS_SAMPLE_SIZE,
  CHAT_JUMP_WINDOW,
  CHAT_MAX_MESSAGES_IN_MEMORY,
  CHAT_PAGE_SIZE,
  CHAT_READ_RECEIPT_DEBOUNCE_MS,
  CHAT_RETRY_BASE_MS,
  CHAT_RETRY_JITTER_RATIO,
  CHAT_RETRY_MAX_ATTEMPTS,
  CHAT_TYPING_DISPLAY_EXPIRY_MS,
  CHAT_TYPING_SEND_THROTTLE_MS,
} from "@/lib/chat/config";
import {
  isChatAudioMime,
  removeChatAttachmentsBestEffort,
  resolveSignedAttachmentUrls,
  uploadChatAttachments,
} from "@/lib/chat/attachments";
import {
  createPrivateConversationChannel,
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import {
  isTransientChatError,
  mapChatError,
  type ChatAttachment,
  type ChatChannelStatus,
  type ChatConnectionState,
  type ChatConversationDetail,
  type ChatDiagnosticsSample,
  type ChatDiagnosticsState,
  type ChatJobEvent,
  type ChatMessage,
  type ChatPendingAttachment,
  type ChatReaction,
} from "@/lib/chat/types";
import type { JobStatus } from "@/lib/customer/types";

interface RawMessageRow {
  id: string;
  seq: number | string;
  conversation_id: string;
  sender_id: string;
  client_id: string;
  body: string;
  reply_to_id: string | null;
  attachments: unknown;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
}

interface RawReactionRow {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

function parseAttachments(raw: unknown): ChatAttachment[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatAttachment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const path = typeof obj.path === "string" ? obj.path : "";
    const rawMime = typeof obj.mime === "string" ? obj.mime : "image/jpeg";
    const allowedImages = CHAT_ALLOWED_IMAGE_TYPES as readonly string[];
    const allowedAudio = CHAT_ALLOWED_AUDIO_TYPES as readonly string[];

    if (!path) continue;
    const size = Number(obj.size ?? 0);

    if (allowedAudio.includes(rawMime)) {
      const name = typeof obj.name === "string" ? obj.name : "voice-message.webm";
      const durRaw = obj.duration_seconds;
      const duration_seconds =
        typeof durRaw === "number" && Number.isFinite(durRaw)
          ? durRaw
          : typeof durRaw === "string" && durRaw.trim() !== "" && Number.isFinite(Number(durRaw))
            ? Number(durRaw)
            : undefined;
      out.push({
        path,
        name,
        mime: rawMime as ChatAttachment["mime"],
        size,
        ...(duration_seconds !== undefined ? { duration_seconds } : {}),
      });
    } else {
      const name = typeof obj.name === "string" ? obj.name : "image.jpg";
      const mime = allowedImages.includes(rawMime)
        ? (rawMime as ChatAttachment["mime"])
        : "image/jpeg";
      const width = Number(obj.width ?? 800);
      const height = Number(obj.height ?? 600);
      out.push({ path, name, mime, size, width, height });
    }
  }
  return out;
}

function normalizeServerMessage(
  row: RawMessageRow,
  reactions: ChatReaction[] = []
): ChatMessage {
  return {
    id: String(row.id),
    seq: Number(row.seq),
    conversation_id: String(row.conversation_id),
    sender_id: String(row.sender_id),
    client_id: String(row.client_id),
    body: String(row.body ?? ""),
    reply_to_id: row.reply_to_id ? String(row.reply_to_id) : null,
    attachments: parseAttachments(row.attachments),
    edited_at: row.edited_at ? String(row.edited_at) : null,
    deleted_at: row.deleted_at ? String(row.deleted_at) : null,
    created_at: String(row.created_at),
    reactions,
    delivery_status: "sent",
    error_message: null,
  };
}

function sortMessagesBySeq(items: ChatMessage[]): ChatMessage[] {
  return [...items].sort((a, b) => a.seq - b.seq);
}

/**
 * Merges incoming messages in O(N + M) via Map index lookups, avoids redundant sorts on monotonic
 * appends, and bounds live history to CHAT_MAX_MESSAGES_IN_MEMORY unless loading older pages.
 */
function mergeMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
  options?: { trimToCap?: boolean }
): ChatMessage[] {
  if (incoming.length === 0) return existing;

  const result = [...existing];
  const byId = new Map<string, number>();
  const byClientId = new Map<string, number>();

  for (let i = 0; i < result.length; i += 1) {
    const item = result[i];
    byId.set(item.id, i);
    if (item.client_id) {
      byClientId.set(item.client_id, i);
    }
  }

  let needsSort = false;
  let lastSeq = result.length > 0 ? result[result.length - 1].seq : -Infinity;

  for (const inc of incoming) {
    let idx = byId.get(inc.id);
    if (idx === undefined && inc.client_id) {
      idx = byClientId.get(inc.client_id);
    }

    if (idx !== undefined) {
      const prev = result[idx];
      if (prev.seq !== inc.seq) {
        needsSort = true;
      }
      result[idx] = {
        ...inc,
        reactions: inc.reactions.length > 0 ? inc.reactions : prev.reactions,
      };
      byId.set(inc.id, idx);
      if (inc.client_id) byClientId.set(inc.client_id, idx);
    } else {
      const newIdx = result.length;
      result.push(inc);
      byId.set(inc.id, newIdx);
      if (inc.client_id) byClientId.set(inc.client_id, newIdx);
      if (inc.seq < lastSeq) {
        needsSort = true;
      } else {
        lastSeq = inc.seq;
      }
    }
  }

  const ordered = needsSort ? sortMessagesBySeq(result) : result;
  if (
    options?.trimToCap !== false &&
    ordered.length > CHAT_MAX_MESSAGES_IN_MEMORY
  ) {
    return ordered.slice(ordered.length - CHAT_MAX_MESSAGES_IN_MEMORY);
  }
  return ordered;
}

function computeBackoffMs(attempt: number): number {
  const base = CHAT_RETRY_BASE_MS * Math.pow(2, attempt);
  const jitter = (Math.random() * 2 - 1) * CHAT_RETRY_JITTER_RATIO * base;
  return Math.max(250, Math.round(base + jitter));
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface UseThreadOptions {
  diagnosticsEnabled?: boolean;
  onConversationRead?: (conversationId: string, seq: number) => void;
  onMessageSummary?: (
    conversationId: string,
    patch: {
      last_message_seq: number;
      last_message_preview: string;
      last_message_at: string;
      last_message_sender_id: string;
    }
  ) => void;
}

function makePreviewText(body: string, attachments: ChatAttachment[]): string {
  const clean = body.trim().replace(/\s+/g, " ");
  if (clean.length > 0) {
    return clean.length > 80 ? `${clean.slice(0, 77)}...` : clean;
  }
  if (attachments.length === 0) return "";
  const audioCount = attachments.filter((a) => isChatAudioMime(a.mime)).length;
  if (attachments.length === 1 && audioCount === 1) return "Voice message";
  if (attachments.length > 1 && audioCount === attachments.length) {
    return `${attachments.length} voice messages`;
  }
  if (attachments.length === 1) return "Photo";
  return `${attachments.length} photos`;
}

interface CachedThreadSnapshot {
  detail: ChatConversationDetail;
  messages: ChatMessage[];
  hasOlder: boolean;
  jobEvents: ChatJobEvent[];
  replyTargets: Record<string, ChatMessage>;
  signedUrls: Record<string, string>;
}

const MAX_THREAD_CACHE_SIZE = 20;
const threadSnapshotCache = new Map<string, CachedThreadSnapshot>();

export function useThread(
  conversationId: string,
  userId: string,
  options?: UseThreadOptions
) {
  const cached =
    userId && conversationId
      ? threadSnapshotCache.get(`${userId}:${conversationId}`)
      : undefined;

  const [detail, setDetail] = useState<ChatConversationDetail | null>(
    cached?.detail ?? null
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    cached?.messages ?? []
  );
  const [replyTargets, setReplyTargets] = useState<Record<string, ChatMessage>>(
    cached?.replyTargets ?? {}
  );
  const replyTargetsRef = useRef<Record<string, ChatMessage>>(
    cached?.replyTargets ?? {}
  );
  const [jobEvents, setJobEvents] = useState<ChatJobEvent[]>(
    cached?.jobEvents ?? []
  );
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>(
    cached?.signedUrls ?? {}
  );

  const [loading, setLoading] = useState(!cached);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(cached?.hasOlder ?? false);
  const [error, setError] = useState<string | null>(null);

  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [channelStatus, setChannelStatus] =
    useState<ChatChannelStatus>("joining");
  const [hasSubscribedOnce, setHasSubscribedOnce] = useState(false);
  const [otherOnline, setOtherOnline] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);

  const [pollingMode, setPollingMode] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ChatDiagnosticsState>({
    connectionState: "reconnecting",
    channelStatus: "joining",
    reconnectCount: 0,
    pollingMode: false,
    pollRequestCount: 0,
    pollBytesTotal: 0,
    pollMessagesReceived: 0,
    samples: [],
  });

  const channelRef = useRef<RealtimeChannel | null>(null);
  const messagesRef = useRef<ChatMessage[]>(cached?.messages ?? []);
  const detailRef = useRef<ChatConversationDetail | null>(
    cached?.detail ?? null
  );
  const lastTypingSentRef = useRef<number>(0);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMarkedReadSeqRef = useRef<number>(0);
  const pendingReadSeqRef = useRef<number>(0);
  const lastPersistedReadSeqRef = useRef<number>(0);
  const hasSubscribedOnceRef = useRef(false);
  const sentTimingsRef = useRef<Map<string, { startedAt: number; sendRttMs: number | null; bytes: number }>>(
    new Map()
  );
  const offlineQueueRef = useRef<
    Array<{
      clientId: string;
      body: string;
      replyToId: string | null;
      pendingAttachments: ChatPendingAttachment[];
      uploadedAttachments?: ChatAttachment[];
    }>
  >([]);
  const flushingQueueRef = useRef(false);
  const tempSeqCounterRef = useRef(1_000_000_000_000);

  const onReadRef = useRef(options?.onConversationRead);
  const onSummaryRef = useRef(options?.onMessageSummary);
  useEffect(() => {
    onReadRef.current = options?.onConversationRead;
    onSummaryRef.current = options?.onMessageSummary;
  }, [options?.onConversationRead, options?.onMessageSummary]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  useEffect(() => {
    replyTargetsRef.current = replyTargets;
  }, [replyTargets]);

  useEffect(() => {
    if (!detail || !userId || !conversationId) return;
    const sentMessages = messages.filter((m) => m.delivery_status === "sent");
    const key = `${userId}:${conversationId}`;
    if (threadSnapshotCache.has(key)) {
      threadSnapshotCache.delete(key);
    }
    threadSnapshotCache.set(key, {
      detail,
      messages: sentMessages,
      hasOlder,
      jobEvents,
      replyTargets,
      signedUrls,
    });
    if (threadSnapshotCache.size > MAX_THREAD_CACHE_SIZE) {
      const oldestKey = threadSnapshotCache.keys().next().value;
      if (oldestKey !== undefined) {
        threadSnapshotCache.delete(oldestKey);
      }
    }
  }, [
    userId,
    conversationId,
    detail,
    messages,
    hasOlder,
    jobEvents,
    replyTargets,
    signedUrls,
  ]);

  const diagnosticsEnabled = Boolean(options?.diagnosticsEnabled);

  const hydrateAttachments = useCallback(async (msgs: ChatMessage[]) => {
    const paths: string[] = [];
    for (const m of msgs) {
      for (const att of m.attachments) {
        if (att.path) paths.push(att.path);
      }
    }
    if (paths.length === 0) return;

    const supabase = createClient();
    const urls = await resolveSignedAttachmentUrls(supabase, paths);
    if (Object.keys(urls).length > 0) {
      setSignedUrls((prev) => ({ ...prev, ...urls }));
    }
  }, []);

  const hydrateMissingReplies = useCallback(
    async (msgs: ChatMessage[]) => {
      const presentIds = new Set(msgs.map((m) => m.id));
      const knownTargets = replyTargetsRef.current;
      const missingIds = Array.from(
        new Set(
          msgs
            .map((m) => m.reply_to_id)
            .filter(
              (id): id is string =>
                Boolean(id) && !presentIds.has(id!) && !knownTargets[id!]
            )
        )
      );
      if (missingIds.length === 0) return;

      const supabase = createClient();
      const { data } = await supabase
        .from("messages")
        .select(
          "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
        )
        .eq("conversation_id", conversationId)
        .in("id", missingIds);

      if (Array.isArray(data) && data.length > 0) {
        setReplyTargets((prev) => {
          const next = { ...prev };
          for (const row of data as RawMessageRow[]) {
            const norm = normalizeServerMessage(row);
            next[norm.id] = norm;
          }
          return next;
        });
      }
    },
    [conversationId]
  );

  const loadReactionsForIds = useCallback(
    async (messageIds: string[]): Promise<Map<string, ChatReaction[]>> => {
      const map = new Map<string, ChatReaction[]>();
      if (messageIds.length === 0) return map;

      const supabase = createClient();
      const { data } = await supabase
        .from("message_reactions")
        .select("message_id, user_id, emoji, created_at")
        .in("message_id", messageIds);

      for (const r of (data ?? []) as RawReactionRow[]) {
        const mId = String(r.message_id);
        const list = map.get(mId) ?? [];
        list.push({
          message_id: mId,
          user_id: String(r.user_id),
          emoji: String(r.emoji),
          created_at: String(r.created_at),
        });
        map.set(mId, list);
      }
      return map;
    },
    []
  );

  const persistMarkRead = useCallback(
    async (seq: number) => {
      if (!conversationId || !userId || seq <= 0) return;
      if (seq <= lastPersistedReadSeqRef.current) return;
      lastPersistedReadSeqRef.current = seq;
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc(
        "mark_conversation_read",
        {
          p_conversation_id: conversationId,
          p_up_to_seq: seq,
        }
      );
      if (!rpcErr && data !== null && data !== undefined) {
        const nextSeq = Number(data);
        lastMarkedReadSeqRef.current = Math.max(
          lastMarkedReadSeqRef.current,
          nextSeq
        );
        lastPersistedReadSeqRef.current = Math.max(
          lastPersistedReadSeqRef.current,
          nextSeq
        );
        setDetail((prev) => {
          if (!prev) return prev;
          const updated =
            prev.customer_id === userId
              ? {
                  ...prev,
                  customer_last_read_seq: Math.max(
                    prev.customer_last_read_seq,
                    nextSeq
                  ),
                }
              : {
                  ...prev,
                  professional_last_read_seq: Math.max(
                    prev.professional_last_read_seq,
                    nextSeq
                  ),
                };
          detailRef.current = updated;
          return updated;
        });
        onReadRef.current?.(conversationId, nextSeq);
      } else {
        // Allow retry if the RPC failed
        if (lastPersistedReadSeqRef.current === seq) {
          lastPersistedReadSeqRef.current = 0;
        }
      }
    },
    [conversationId, userId]
  );

  const loadInitialThread = useCallback(async () => {
    if (!conversationId || !userId) return;
    if (!detailRef.current) {
      setLoading(true);
    }
    setError(null);

    try {
      const supabase = createClient();
      // RTT 1: Fetch conversation row, initial page of messages, and Lahore areas in parallel
      const [convRes, msgsRes, allAreas] = await Promise.all([
        supabase
          .from("conversations")
          .select(
            "id, job_id, customer_id, professional_id, customer_last_read_seq, professional_last_read_seq, last_message_seq"
          )
          .eq("id", conversationId)
          .maybeSingle(),
        supabase
          .from("messages")
          .select(
            "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
          )
          .eq("conversation_id", conversationId)
          .order("seq", { ascending: false })
          .limit(CHAT_PAGE_SIZE),
        fetchClientAreas(supabase),
      ]);

      const { data: convRow, error: convErr } = convRes;
      if (convErr) throw convErr;
      if (!convRow) {
        throw new Error("not_participant: Conversation not found.");
      }

      const otherUserId =
        String(convRow.customer_id) === userId
          ? String(convRow.professional_id)
          : String(convRow.customer_id);
      const jobId = String(convRow.job_id);
      const rawMsgs = ((msgsRes.data ?? []) as RawMessageRow[]).reverse();

      // RTT 2: Fetch job/counterpart metadata + reactions for loaded messages in parallel
      const [
        jobRes,
        profileRes,
        contactRes,
        offerRes,
        eventsRes,
        locationRes,
        reactionMap,
      ] = await Promise.all([
        supabase
          .from("jobs")
          .select("id, title, status, area_id")
          .eq("id", jobId)
          .maybeSingle(),
        supabase
          .from("profiles")
          .select("id, full_name")
          .eq("id", otherUserId)
          .maybeSingle(),
        supabase
          .from("contact_details")
          .select("phone")
          .eq("profile_id", otherUserId)
          .maybeSingle(),
        supabase
          .from("offers")
          .select("price, eta_minutes")
          .eq("job_id", jobId)
          .eq("status", "accepted")
          .maybeSingle(),
        supabase
          .from("job_events")
          .select("id, from_status, to_status, actor_id, note, at")
          .eq("job_id", jobId)
          .order("at", { ascending: true }),
        supabase
          .from("job_locations")
          .select("lat, lng, address_note")
          .eq("job_id", jobId)
          .maybeSingle(),
        loadReactionsForIds(rawMsgs.map((m) => String(m.id))),
      ]);

      let areaName = "Lahore";
      if (jobRes.data?.area_id) {
        const matchedArea = allAreas.find(
          (a) => a.id === Number(jobRes.data?.area_id)
        );
        if (matchedArea?.name) {
          areaName = matchedArea.name;
        }
      }

      const nextDetail: ChatConversationDetail = {
        id: String(convRow.id),
        job_id: jobId,
        job_title: jobRes.data?.title
          ? String(jobRes.data.title)
          : "Service job",
        job_status: (jobRes.data?.status
          ? String(jobRes.data.status)
          : "Assigned") as JobStatus,
        job_area_name: areaName,
        customer_id: String(convRow.customer_id),
        professional_id: String(convRow.professional_id),
        other_user_id: otherUserId,
        other_user_name: profileRes.data?.full_name
          ? String(profileRes.data.full_name)
          : "User",
        other_user_phone:
          !contactRes.error && contactRes.data?.phone
            ? String(contactRes.data.phone)
            : null,
        agreed_price: offerRes.data ? Number(offerRes.data.price) : null,
        agreed_eta_minutes: offerRes.data
          ? Number(offerRes.data.eta_minutes)
          : null,
        customer_last_read_seq: Number(convRow.customer_last_read_seq ?? 0),
        professional_last_read_seq: Number(
          convRow.professional_last_read_seq ?? 0
        ),
        last_message_seq:
          convRow.last_message_seq !== null &&
          convRow.last_message_seq !== undefined
            ? Number(convRow.last_message_seq)
            : null,
        has_readable_location: Boolean(!locationRes.error && locationRes.data),
        job_location:
          !locationRes.error && locationRes.data
            ? {
                lat: Number(locationRes.data.lat),
                lng: Number(locationRes.data.lng),
                address_note: locationRes.data.address_note
                  ? String(locationRes.data.address_note)
                  : null,
              }
            : null,
      };

      const normalized = rawMsgs.map((m) =>
        normalizeServerMessage(m, reactionMap.get(String(m.id)) ?? [])
      );

      const latestLoadedSeq =
        normalized.length > 0 ? normalized[normalized.length - 1].seq : 0;
      const targetReadSeq = Math.max(
        latestLoadedSeq,
        nextDetail.last_message_seq ?? 0
      );
      const myReadSeq =
        nextDetail.customer_id === userId
          ? nextDetail.customer_last_read_seq
          : nextDetail.professional_last_read_seq;

      const resolvedDetail: ChatConversationDetail =
        targetReadSeq > myReadSeq
          ? nextDetail.customer_id === userId
            ? { ...nextDetail, customer_last_read_seq: targetReadSeq }
            : { ...nextDetail, professional_last_read_seq: targetReadSeq }
          : nextDetail;

      detailRef.current = resolvedDetail;
      lastMarkedReadSeqRef.current = Math.max(
        lastMarkedReadSeqRef.current,
        myReadSeq,
        targetReadSeq
      );
      if (targetReadSeq <= myReadSeq) {
        lastPersistedReadSeqRef.current = Math.max(
          lastPersistedReadSeqRef.current,
          myReadSeq
        );
      }

      setDetail(resolvedDetail);
      setMessages(normalized);
      setHasOlder((msgsRes.data ?? []).length >= CHAT_PAGE_SIZE);
      setJobEvents(
        (eventsRes.data ?? []).map((ev) => ({
          id: String(ev.id),
          from_status: ev.from_status ? String(ev.from_status) : null,
          to_status: String(ev.to_status),
          actor_id: ev.actor_id ? String(ev.actor_id) : null,
          note: ev.note ? String(ev.note) : null,
          at: String(ev.at),
        }))
      );

      if (targetReadSeq > myReadSeq) {
        onReadRef.current?.(conversationId, targetReadSeq);
        void persistMarkRead(targetReadSeq);
      } else if (myReadSeq > 0) {
        onReadRef.current?.(conversationId, myReadSeq);
      }

      void hydrateAttachments(normalized);
      void hydrateMissingReplies(normalized);
    } catch (err) {
      setError(mapChatError(err));
    } finally {
      setLoading(false);
    }
  }, [
    conversationId,
    userId,
    loadReactionsForIds,
    hydrateAttachments,
    hydrateMissingReplies,
    persistMarkRead,
  ]);

  const catchUpThread = useCallback(
    async (recordPollStats = false) => {
      if (!conversationId || !userId) return;
      const supabase = createClient();

      const serverMessages = messagesRef.current.filter(
        (m) => m.delivery_status === "sent"
      );
      const highestSeq =
        serverMessages.length > 0
          ? serverMessages[serverMessages.length - 1].seq
          : 0;

      const existingIds = serverMessages.map((m) => m.id);
      const [newMsgsRes, convMetaRes, existingReactionMap] = await Promise.all([
        supabase
          .from("messages")
          .select(
            "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
          )
          .eq("conversation_id", conversationId)
          .gt("seq", highestSeq)
          .order("seq", { ascending: true }),
        supabase
          .from("conversations")
          .select(
            "customer_last_read_seq, professional_last_read_seq, last_message_seq"
          )
          .eq("id", conversationId)
          .maybeSingle(),
        loadReactionsForIds(existingIds),
      ]);

      const newRows = (newMsgsRes.data ?? []) as RawMessageRow[];
      const newIds = newRows.map((r) => String(r.id));
      const reactionMap = new Map(existingReactionMap);
      if (newIds.length > 0) {
        const newReactions = await loadReactionsForIds(newIds);
        for (const [k, v] of newReactions) {
          reactionMap.set(k, v);
        }
      }
      const allLoadedIds = Array.from(new Set([...existingIds, ...newIds]));

      if (newRows.length > 0) {
        const incoming = newRows.map((r) =>
          normalizeServerMessage(r, reactionMap.get(String(r.id)) ?? [])
        );
        setMessages((prev) => mergeMessages(prev, incoming));
        void hydrateAttachments(incoming);
        void hydrateMissingReplies(incoming);
      } else if (allLoadedIds.length > 0) {
        setMessages((prev) =>
          prev.map((m) =>
            m.delivery_status === "sent"
              ? { ...m, reactions: reactionMap.get(m.id) ?? [] }
              : m
          )
        );
      }

      if (convMetaRes.data) {
        const meta = convMetaRes.data;
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                customer_last_read_seq: Number(
                  meta.customer_last_read_seq ?? prev.customer_last_read_seq
                ),
                professional_last_read_seq: Number(
                  meta.professional_last_read_seq ??
                    prev.professional_last_read_seq
                ),
                last_message_seq:
                  meta.last_message_seq !== null &&
                  meta.last_message_seq !== undefined
                    ? Number(meta.last_message_seq)
                    : prev.last_message_seq,
              }
            : prev
        );
      }

      if (recordPollStats && diagnosticsEnabled) {
        const byteCount = new TextEncoder().encode(
          JSON.stringify({
            messages: newRows,
            conversation: convMetaRes.data ?? null,
          })
        ).length;
        setDiagnostics((prev) => {
          const newSamples: ChatDiagnosticsSample[] = newRows.map((r) => {
            const latencyMs = Math.max(
              0,
              Date.now() - new Date(String(r.created_at)).getTime()
            );
            return {
              id: String(r.id),
              client_id: String(r.client_id),
              timestamp: new Date().toISOString(),
              sendRttMs: null,
              echoLatencyMs: latencyMs,
              mode: "polling",
              bytes: byteCount,
            };
          });
          return {
            ...prev,
            pollRequestCount: prev.pollRequestCount + 1,
            pollBytesTotal: prev.pollBytesTotal + byteCount,
            pollMessagesReceived: prev.pollMessagesReceived + newRows.length,
            samples: [...prev.samples, ...newSamples].slice(
              -CHAT_DIAGNOSTICS_SAMPLE_SIZE
            ),
          };
        });
      }
    },
    [
      conversationId,
      userId,
      diagnosticsEnabled,
      loadReactionsForIds,
      hydrateAttachments,
      hydrateMissingReplies,
    ]
  );

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasOlder) return false;
    const serverMsgs = messagesRef.current.filter(
      (m) => m.delivery_status === "sent"
    );
    if (serverMsgs.length === 0) return false;
    const minSeq = serverMsgs[0].seq;

    setLoadingOlder(true);
    try {
      const supabase = createClient();
      const { data, error: qErr } = await supabase
        .from("messages")
        .select(
          "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
        )
        .eq("conversation_id", conversationId)
        .lt("seq", minSeq)
        .order("seq", { ascending: false })
        .limit(CHAT_PAGE_SIZE);

      if (qErr) throw qErr;
      const rows = ((data ?? []) as RawMessageRow[]).reverse();
      const reactionMap = await loadReactionsForIds(
        rows.map((r) => String(r.id))
      );
      const older = rows.map((r) =>
        normalizeServerMessage(r, reactionMap.get(String(r.id)) ?? [])
      );

      setMessages((prev) => mergeMessages(prev, older, { trimToCap: false }));
      setHasOlder((data ?? []).length >= CHAT_PAGE_SIZE);
      void hydrateAttachments(older);
      void hydrateMissingReplies(older);
      return older.length > 0;
    } catch {
      return false;
    } finally {
      setLoadingOlder(false);
    }
  }, [
    conversationId,
    loadingOlder,
    hasOlder,
    loadReactionsForIds,
    hydrateAttachments,
    hydrateMissingReplies,
  ]);

  const loadAroundSeq = useCallback(
    async (targetSeq: number) => {
      const supabase = createClient();
      const [beforeRes, afterRes] = await Promise.all([
        supabase
          .from("messages")
          .select(
            "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
          )
          .eq("conversation_id", conversationId)
          .lte("seq", targetSeq)
          .order("seq", { ascending: false })
          .limit(CHAT_JUMP_WINDOW + 1),
        supabase
          .from("messages")
          .select(
            "id, seq, conversation_id, sender_id, client_id, body, reply_to_id, attachments, edited_at, deleted_at, created_at"
          )
          .eq("conversation_id", conversationId)
          .gt("seq", targetSeq)
          .order("seq", { ascending: true })
          .limit(CHAT_JUMP_WINDOW),
      ]);

      const combinedRaw = [
        ...((beforeRes.data ?? []) as RawMessageRow[]).reverse(),
        ...((afterRes.data ?? []) as RawMessageRow[]),
      ];
      if (combinedRaw.length === 0) return;

      const reactionMap = await loadReactionsForIds(
        combinedRaw.map((r) => String(r.id))
      );
      const normalized = combinedRaw.map((r) =>
        normalizeServerMessage(r, reactionMap.get(String(r.id)) ?? [])
      );

      setMessages((prev) => mergeMessages(prev, normalized));
      void hydrateAttachments(normalized);
      void hydrateMissingReplies(normalized);
    },
    [
      conversationId,
      loadReactionsForIds,
      hydrateAttachments,
      hydrateMissingReplies,
    ]
  );

  // Execute the actual send RPC with exponential backoff + jitter
  const executeSendWithRetry = useCallback(
    async (params: {
      clientId: string;
      body: string;
      replyToId: string | null;
      pendingAttachments: ChatPendingAttachment[];
      uploadedAttachments?: ChatAttachment[];
    }) => {
      const supabase = createClient();
      const startedAt =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      let uploaded = params.uploadedAttachments ?? [];

      try {
        if (uploaded.length === 0 && params.pendingAttachments.length > 0) {
          uploaded = await uploadChatAttachments(
            supabase,
            conversationId,
            params.clientId,
            params.pendingAttachments
          );
        }

        let lastErr: unknown = null;
        for (let attempt = 0; attempt <= CHAT_RETRY_MAX_ATTEMPTS; attempt += 1) {
          try {
            const callStarted =
              typeof performance !== "undefined" ? performance.now() : Date.now();
            const { data, error: rpcErr } = await supabase.rpc("send_message", {
              p_conversation_id: conversationId,
              p_client_id: params.clientId,
              p_body: params.body,
              p_reply_to: params.replyToId,
              p_attachments: uploaded,
            });
            const callEnded =
              typeof performance !== "undefined" ? performance.now() : Date.now();

            if (rpcErr) {
              throw rpcErr;
            }

            const serverRow = data as RawMessageRow;
            const normalized = normalizeServerMessage(serverRow);
            const sendRttMs = Math.round(callEnded - callStarted);
            const bytes = new TextEncoder().encode(
              JSON.stringify(serverRow)
            ).length;

            if (diagnosticsEnabled) {
              sentTimingsRef.current.set(params.clientId, {
                startedAt,
                sendRttMs,
                bytes,
              });
              // Fallback sample in case broadcast arrives after or polling is active
              setDiagnostics((prev) => {
                const exists = prev.samples.some(
                  (s) => s.client_id === params.clientId
                );
                if (exists) return prev;
                return {
                  ...prev,
                  samples: [
                    ...prev.samples,
                    {
                      id: normalized.id,
                      client_id: params.clientId,
                      timestamp: new Date().toISOString(),
                      sendRttMs,
                      echoLatencyMs: null,
                      mode: pollingMode ? ("polling" as const) : ("realtime" as const),
                      bytes,
                    },
                  ].slice(-CHAT_DIAGNOSTICS_SAMPLE_SIZE),
                };
              });
            }

            // Revoke local object preview URLs once server confirms
            for (const att of params.pendingAttachments) {
              URL.revokeObjectURL(att.previewUrl);
            }

            setMessages((prev) => mergeMessages(prev, [normalized]));
            void hydrateAttachments([normalized]);
            onSummaryRef.current?.(conversationId, {
              last_message_seq: normalized.seq,
              last_message_preview: makePreviewText(
                normalized.body,
                normalized.attachments
              ),
              last_message_at: normalized.created_at,
              last_message_sender_id: normalized.sender_id,
            });
            return;
          } catch (err) {
            lastErr = err;
            if (
              attempt < CHAT_RETRY_MAX_ATTEMPTS &&
              isTransientChatError(err) &&
              (typeof navigator === "undefined" || navigator.onLine)
            ) {
              await waitMs(computeBackoffMs(attempt));
              continue;
            }
            break;
          }
        }

        // If all retries failed, clean up newly uploaded attachments if send failed
        if (uploaded.length > 0 && isTransientChatError(lastErr) === false) {
          await removeChatAttachmentsBestEffort(
            supabase,
            uploaded.map((u) => u.path)
          );
          uploaded = [];
        }

        const friendly = mapChatError(lastErr);
        setMessages((prev) =>
          prev.map((m) =>
            m.client_id === params.clientId
              ? {
                  ...m,
                  delivery_status: "failed",
                  error_message: friendly,
                  attachments: uploaded.length > 0 ? uploaded : m.attachments,
                }
              : m
          )
        );
      } catch (uploadErr) {
        const friendly = mapChatError(uploadErr);
        setMessages((prev) =>
          prev.map((m) =>
            m.client_id === params.clientId
              ? {
                  ...m,
                  delivery_status: "failed",
                  error_message: friendly,
                }
              : m
          )
        );
      }
    },
    [conversationId, diagnosticsEnabled, pollingMode, hydrateAttachments]
  );

  const flushOfflineQueue = useCallback(async () => {
    if (flushingQueueRef.current || offlineQueueRef.current.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    flushingQueueRef.current = true;
    try {
      while (offlineQueueRef.current.length > 0) {
        if (typeof navigator !== "undefined" && !navigator.onLine) break;
        const next = offlineQueueRef.current.shift();
        if (next) {
          await executeSendWithRetry(next);
        }
      }
    } finally {
      flushingQueueRef.current = false;
    }
  }, [executeSendWithRetry]);

  const sendMessage = useCallback(
    async (
      body: string,
      replyToId: string | null = null,
      pendingAttachments: ChatPendingAttachment[] = []
    ) => {
      const trimmed = body.trim();
      if (!trimmed && pendingAttachments.length === 0) return;
      if (
        detailRef.current &&
        (CHAT_CLOSED_STATUSES as readonly string[]).includes(
          detailRef.current.job_status
        )
      ) {
        return;
      }

      const clientId = crypto.randomUUID();
      const tempSeq = tempSeqCounterRef.current++;

      const optimistic: ChatMessage = {
        id: `optimistic-${clientId}`,
        seq: tempSeq,
        conversation_id: conversationId,
        sender_id: userId,
        client_id: clientId,
        body: trimmed,
        reply_to_id: replyToId,
        attachments: pendingAttachments.map((att) =>
          att.kind === "audio"
            ? {
                path: "",
                name: att.name,
                mime: att.mime,
                size: att.compressedSize,
                ...(typeof att.durationSeconds === "number"
                  ? { duration_seconds: att.durationSeconds }
                  : {}),
              }
            : {
                path: "",
                name: att.name,
                mime: att.mime,
                size: att.compressedSize,
                width: att.width ?? 800,
                height: att.height ?? 600,
              }
        ),
        edited_at: null,
        deleted_at: null,
        created_at: new Date().toISOString(),
        reactions: [],
        delivery_status: "sending",
        local_pending_attachments: pendingAttachments,
      };

      setMessages((prev) => [...prev, optimistic]);

      // Send typing stop signal
      if (channelRef.current && lastTypingSentRef.current > 0) {
        lastTypingSentRef.current = 0;
        void channelRef.current.send({
          type: "broadcast",
          event: "typing",
          payload: { user_id: userId, is_typing: false },
        });
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        offlineQueueRef.current.push({
          clientId,
          body: trimmed,
          replyToId,
          pendingAttachments,
        });
        return;
      }

      await executeSendWithRetry({
        clientId,
        body: trimmed,
        replyToId,
        pendingAttachments,
      });
    },
    [conversationId, userId, executeSendWithRetry]
  );

  const retryFailedMessage = useCallback(
    async (clientId: string) => {
      const target = messagesRef.current.find((m) => m.client_id === clientId);
      if (!target || target.delivery_status !== "failed") return;

      setMessages((prev) =>
        prev.map((m) =>
          m.client_id === clientId
            ? { ...m, delivery_status: "sending", error_message: null }
            : m
        )
      );

      const hasUploadedPaths =
        target.attachments.length > 0 &&
        target.attachments.every((a) => Boolean(a.path));

      await executeSendWithRetry({
        clientId: target.client_id,
        body: target.body,
        replyToId: target.reply_to_id,
        pendingAttachments: target.local_pending_attachments ?? [],
        uploadedAttachments: hasUploadedPaths ? target.attachments : undefined,
      });
    },
    [executeSendWithRetry]
  );

  const discardFailedMessage = useCallback((clientId: string) => {
    const target = messagesRef.current.find((m) => m.client_id === clientId);
    if (target?.local_pending_attachments) {
      for (const att of target.local_pending_attachments) {
        URL.revokeObjectURL(att.previewUrl);
      }
    }
    offlineQueueRef.current = offlineQueueRef.current.filter(
      (q) => q.clientId !== clientId
    );
    setMessages((prev) => prev.filter((m) => m.client_id !== clientId));
  }, []);

  const editMessage = useCallback(
    async (messageId: string, nextBody: string) => {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("edit_message", {
        p_message_id: messageId,
        p_body: nextBody,
      });
      if (rpcErr) {
        throw new Error(mapChatError(rpcErr));
      }
      const updated = normalizeServerMessage(data as RawMessageRow);
      setMessages((prev) => mergeMessages(prev, [updated]));
      if (detailRef.current?.last_message_seq === updated.seq) {
        onSummaryRef.current?.(conversationId, {
          last_message_seq: updated.seq,
          last_message_preview: makePreviewText(
            updated.body,
            updated.attachments
          ),
          last_message_at: updated.created_at,
          last_message_sender_id: updated.sender_id,
        });
      }
    },
    [conversationId]
  );

  const deleteMessage = useCallback(
    async (messageId: string) => {
      const existing = messagesRef.current.find((m) => m.id === messageId);
      const attachmentPaths = (existing?.attachments ?? [])
        .map((a) => a.path)
        .filter(Boolean);

      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("delete_message", {
        p_message_id: messageId,
      });
      if (rpcErr) {
        throw new Error(mapChatError(rpcErr));
      }

      if (attachmentPaths.length > 0) {
        await removeChatAttachmentsBestEffort(supabase, attachmentPaths);
      }

      const updated = normalizeServerMessage(data as RawMessageRow, []);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === updated.id
            ? { ...updated, reactions: [] }
            : m
        )
      );
      if (detailRef.current?.last_message_seq === updated.seq) {
        onSummaryRef.current?.(conversationId, {
          last_message_seq: updated.seq,
          last_message_preview: "",
          last_message_at: updated.created_at,
          last_message_sender_id: updated.sender_id,
        });
      }
    },
    [conversationId]
  );

  const toggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (
        detailRef.current &&
        (CHAT_CLOSED_STATUSES as readonly string[]).includes(
          detailRef.current.job_status
        )
      ) {
        return;
      }
      let previousReactions: ChatMessage["reactions"] | null = null;

      // Optimistic reaction toggle with snapshot for rollback on failure
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          previousReactions = m.reactions;
          const hasMine = m.reactions.some(
            (r) => r.user_id === userId && r.emoji === emoji
          );
          if (hasMine) {
            return {
              ...m,
              reactions: m.reactions.filter(
                (r) => !(r.user_id === userId && r.emoji === emoji)
              ),
            };
          }
          return {
            ...m,
            reactions: [
              ...m.reactions,
              {
                message_id: messageId,
                user_id: userId,
                emoji,
                created_at: new Date().toISOString(),
              },
            ],
          };
        })
      );

      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("toggle_reaction", {
        p_message_id: messageId,
        p_emoji: emoji,
      });
      if (rpcErr) {
        if (previousReactions !== null) {
          const rollback = previousReactions;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === messageId ? { ...m, reactions: rollback } : m
            )
          );
        }
        throw new Error(mapChatError(rpcErr));
      }

      const res = (data ?? {}) as { reacted?: boolean };
      const reacted = Boolean(res.reacted);

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const withoutMine = m.reactions.filter(
            (r) => !(r.user_id === userId && r.emoji === emoji)
          );
          if (!reacted) {
            return { ...m, reactions: withoutMine };
          }
          const existingMine = m.reactions.find(
            (r) => r.user_id === userId && r.emoji === emoji
          );
          return {
            ...m,
            reactions: [
              ...withoutMine,
              existingMine ?? {
                message_id: messageId,
                user_id: userId,
                emoji,
                created_at: new Date().toISOString(),
              },
            ],
          };
        })
      );
    },
    [userId]
  );

  const markReadUpTo = useCallback(
    (seq: number) => {
      if (!conversationId || !userId || seq <= 0) return;
      const curDetail = detailRef.current;
      if (!curDetail) return;

      const myReadSeq =
        curDetail.customer_id === userId
          ? curDetail.customer_last_read_seq
          : curDetail.professional_last_read_seq;

      if (seq <= Math.max(myReadSeq, lastMarkedReadSeqRef.current)) return;

      lastMarkedReadSeqRef.current = seq;
      pendingReadSeqRef.current = Math.max(pendingReadSeqRef.current, seq);

      setDetail((prev) => {
        if (!prev) return prev;
        const updated =
          prev.customer_id === userId
            ? {
                ...prev,
                customer_last_read_seq: Math.max(
                  prev.customer_last_read_seq,
                  seq
                ),
              }
            : {
                ...prev,
                professional_last_read_seq: Math.max(
                  prev.professional_last_read_seq,
                  seq
                ),
              };
        detailRef.current = updated;
        return updated;
      });
      onReadRef.current?.(conversationId, seq);

      if (readDebounceRef.current) {
        clearTimeout(readDebounceRef.current);
      }
      readDebounceRef.current = setTimeout(() => {
        readDebounceRef.current = null;
        const target = pendingReadSeqRef.current;
        if (target > lastPersistedReadSeqRef.current) {
          void persistMarkRead(target);
        }
      }, CHAT_READ_RECEIPT_DEBOUNCE_MS);
    },
    [conversationId, userId, persistMarkRead]
  );

  const notifyTyping = useCallback(
    (isTyping: boolean) => {
      const ch = channelRef.current;
      if (!ch || pollingMode) return;
      if (
        detailRef.current &&
        (CHAT_CLOSED_STATUSES as readonly string[]).includes(
          detailRef.current.job_status
        )
      ) {
        return;
      }
      const now = Date.now();
      if (isTyping && now - lastTypingSentRef.current < CHAT_TYPING_SEND_THROTTLE_MS) {
        return;
      }
      lastTypingSentRef.current = isTyping ? now : 0;
      void ch.send({
        type: "broadcast",
        event: "typing",
        payload: { user_id: userId, is_typing: isTyping },
      });
    },
    [userId, pollingMode]
  );

  // Initial load + online/offline + beforeunload listeners
  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void loadInitialThread();
    }, 0);

    const handleOnline = () => {
      setOnline(true);
      void flushOfflineQueue();
      void catchUpThread(false);
    };
    const handleOffline = () => {
      setOnline(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      clearTimeout(initialTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (readDebounceRef.current) {
        clearTimeout(readDebounceRef.current);
        readDebounceRef.current = null;
        if (pendingReadSeqRef.current > lastPersistedReadSeqRef.current) {
          void persistMarkRead(pendingReadSeqRef.current);
        }
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [loadInitialThread, flushOfflineQueue, catchUpThread, persistMarkRead]);

  // Warn on page unload only while unsent or failed messages remain in memory
  useEffect(() => {
    const hasUnsent = messages.some(
      (m) => m.delivery_status === "sending" || m.delivery_status === "failed"
    );
    if (!hasUnsent) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [messages]);

  // Realtime private channel subscription (or polling comparison mode when diagnostics active)
  useEffect(() => {
    if (!conversationId || !userId) return;
    const supabase = createClient();
    let active = true;

    if (pollingMode) {
      const pollTimer = setInterval(() => {
        if (active) {
          void catchUpThread(true);
        }
      }, CHAT_DIAGNOSTICS_POLL_INTERVAL_MS);

      return () => {
        active = false;
        clearInterval(pollTimer);
      };
    }

    hasSubscribedOnceRef.current = false;

    const stopAuthRefresh = subscribeRealtimeAuthRefresh(supabase, () => {
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    });

    const syncPresenceState = (ch: RealtimeChannel) => {
      const curDetail = detailRef.current;
      if (!curDetail) return;
      const state = ch.presenceState();
      const present = Boolean(
        state[curDetail.other_user_id] &&
          state[curDetail.other_user_id].length > 0
      );
      setOtherOnline(present);
    };

    const trackVisibilityPresence = (ch: RealtimeChannel) => {
      if (document.visibilityState === "visible") {
        void ch.track({ user_id: userId, active_at: new Date().toISOString() });
      } else {
        void ch.untrack();
      }
    };

    const connect = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;

      const ch = createPrivateConversationChannel(
        supabase,
        conversationId,
        userId
      );
      channelRef.current = ch;

      const handleBroadcastRow = (msg: { payload?: unknown }) => {
        if (!active) return;
        const outer = (msg?.payload ?? msg) as Record<string, unknown>;
        const rawRec = (outer.record ?? outer) as RawMessageRow;
        if (!rawRec || !rawRec.id) return;

        const existing = messagesRef.current.find((m) => m.id === String(rawRec.id));
        const normalized = normalizeServerMessage(
          rawRec,
          existing?.reactions ?? []
        );
        setMessages((prev) => mergeMessages(prev, [normalized]));
        void hydrateAttachments([normalized]);
        void hydrateMissingReplies([normalized]);

        if (normalized.sender_id !== userId) {
          setOtherTyping(false);
        }

        if (diagnosticsEnabled && normalized.client_id) {
          const timing = sentTimingsRef.current.get(normalized.client_id);
          if (timing) {
            const echoLatencyMs = Math.round(
              (typeof performance !== "undefined"
                ? performance.now()
                : Date.now()) - timing.startedAt
            );
            sentTimingsRef.current.delete(normalized.client_id);
            setDiagnostics((prev) => ({
              ...prev,
              samples: [
                ...prev.samples.filter(
                  (s) => s.client_id !== normalized.client_id
                ),
                {
                  id: normalized.id,
                  client_id: normalized.client_id,
                  timestamp: new Date().toISOString(),
                  sendRttMs: timing.sendRttMs,
                  echoLatencyMs,
                  mode: "realtime" as const,
                  bytes: timing.bytes,
                },
              ].slice(-CHAT_DIAGNOSTICS_SAMPLE_SIZE),
            }));
          }
        }
      };

      ch.on("broadcast", { event: "INSERT" }, handleBroadcastRow)
        .on("broadcast", { event: "UPDATE" }, handleBroadcastRow)
        .on("broadcast", { event: "reaction_changed" }, (msg) => {
          if (!active) return;
          const p = (msg?.payload ?? msg) as {
            op?: string;
            message_id?: string;
            user_id?: string;
            emoji?: string;
          };
          const mId = p.message_id ? String(p.message_id) : "";
          const uId = p.user_id ? String(p.user_id) : "";
          const emoji = p.emoji ? String(p.emoji) : "";
          if (!mId || !uId || !emoji) return;

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== mId) return m;
              const filtered = m.reactions.filter(
                (r) => !(r.user_id === uId && r.emoji === emoji)
              );
              if (p.op === "DELETE") {
                return { ...m, reactions: filtered };
              }
              return {
                ...m,
                reactions: [
                  ...filtered,
                  {
                    message_id: mId,
                    user_id: uId,
                    emoji,
                    created_at: new Date().toISOString(),
                  },
                ],
              };
            })
          );
        })
        .on("broadcast", { event: "read_receipt" }, (msg) => {
          if (!active) return;
          const p = (msg?.payload ?? msg) as {
            user_id?: string;
            last_read_seq?: number;
          };
          const uId = p.user_id ? String(p.user_id) : "";
          const readSeq = Number(p.last_read_seq ?? 0);
          if (!uId) return;

          setDetail((prev) => {
            if (!prev) return prev;
            if (uId === prev.customer_id) {
              return {
                ...prev,
                customer_last_read_seq: Math.max(
                  prev.customer_last_read_seq,
                  readSeq
                ),
              };
            }
            if (uId === prev.professional_id) {
              return {
                ...prev,
                professional_last_read_seq: Math.max(
                  prev.professional_last_read_seq,
                  readSeq
                ),
              };
            }
            return prev;
          });
        })
        .on("broadcast", { event: "typing" }, (msg) => {
          if (!active) return;
          const p = (msg?.payload ?? msg) as {
            user_id?: string;
            is_typing?: boolean;
          };
          if (!p.user_id || String(p.user_id) === userId) return;

          if (typingTimeoutRef.current) {
            clearTimeout(typingTimeoutRef.current);
          }
          if (p.is_typing) {
            setOtherTyping(true);
            typingTimeoutRef.current = setTimeout(() => {
              setOtherTyping(false);
            }, CHAT_TYPING_DISPLAY_EXPIRY_MS);
          } else {
            setOtherTyping(false);
          }
        })
        .on("presence", { event: "sync" }, () => syncPresenceState(ch))
        .on("presence", { event: "join" }, () => syncPresenceState(ch))
        .on("presence", { event: "leave" }, () => syncPresenceState(ch))
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            setChannelStatus("subscribed");
            setHasSubscribedOnce(true);
            const isReconnect = hasSubscribedOnceRef.current;
            if (isReconnect) {
              setDiagnostics((prev) => ({
                ...prev,
                reconnectCount: prev.reconnectCount + 1,
              }));
            }
            hasSubscribedOnceRef.current = true;
            trackVisibilityPresence(ch);
            if (isReconnect) {
              void catchUpThread(false);
            }
            void flushOfflineQueue();
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setChannelStatus("errored");
          } else if (status === "CLOSED") {
            setChannelStatus("closed");
          }
        });
    };

    void connect();

    const handleVisibility = () => {
      if (channelRef.current) {
        trackVisibilityPresence(channelRef.current);
      }
      if (document.visibilityState === "visible") {
        void catchUpThread(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      stopAuthRefresh();
      document.removeEventListener("visibilitychange", handleVisibility);
      if (channelRef.current) {
        void channelRef.current.untrack();
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [
    conversationId,
    userId,
    pollingMode,
    diagnosticsEnabled,
    catchUpThread,
    flushOfflineQueue,
    hydrateAttachments,
    hydrateMissingReplies,
  ]);

  const effectiveChannelStatus: ChatChannelStatus = pollingMode
    ? "closed"
    : channelStatus;
  const effectiveOtherOnline = pollingMode ? false : otherOnline;
  const effectiveOtherTyping = pollingMode ? false : otherTyping;

  const connectionState: ChatConnectionState = useMemo(() => {
    if (!online) return "offline";
    if (pollingMode) return "connected";
    if (effectiveChannelStatus === "subscribed") return "connected";
    if (effectiveChannelStatus === "joining" && !hasSubscribedOnce) {
      return "connected";
    }
    return "reconnecting";
  }, [online, pollingMode, effectiveChannelStatus, hasSubscribedOnce]);

  const combinedDiagnostics: ChatDiagnosticsState = useMemo(
    () => ({
      ...diagnostics,
      connectionState,
      channelStatus: effectiveChannelStatus,
      pollingMode,
    }),
    [diagnostics, connectionState, effectiveChannelStatus, pollingMode]
  );

  const isClosed = useMemo(() => {
    if (!detail) return false;
    return (CHAT_CLOSED_STATUSES as readonly string[]).includes(
      detail.job_status
    );
  }, [detail]);

  const isDisputed = detail?.job_status === "Disputed";

  const otherLastReadSeq = useMemo(() => {
    if (!detail) return 0;
    return detail.customer_id === userId
      ? detail.professional_last_read_seq
      : detail.customer_last_read_seq;
  }, [detail, userId]);

  const myLastReadSeq = useMemo(() => {
    if (!detail) return 0;
    return detail.customer_id === userId
      ? detail.customer_last_read_seq
      : detail.professional_last_read_seq;
  }, [detail, userId]);

  return {
    detail,
    messages,
    replyTargets,
    jobEvents,
    signedUrls,
    loading,
    loadingOlder,
    hasOlder,
    error,
    connectionState,
    channelStatus: effectiveChannelStatus,
    otherOnline: effectiveOtherOnline,
    otherTyping: effectiveOtherTyping,
    isClosed,
    isDisputed,
    myLastReadSeq,
    otherLastReadSeq,
    pollingMode,
    setPollingMode,
    diagnostics: combinedDiagnostics,
    reload: loadInitialThread,
    loadOlder,
    loadAroundSeq,
    sendMessage,
    retryFailedMessage,
    discardFailedMessage,
    editMessage,
    deleteMessage,
    toggleReaction,
    markReadUpTo,
    notifyTyping,
  };
}
