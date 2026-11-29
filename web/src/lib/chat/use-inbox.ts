"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { CHAT_INBOX_PAGE_SIZE } from "@/lib/chat/config";
import {
  createPrivateInboxChannel,
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import {
  mapChatError,
  type ChatConversationSummary,
} from "@/lib/chat/types";
import type { JobStatus } from "@/lib/customer/types";

interface RawInboxRow {
  id: string;
  job_id: string;
  job_title: string;
  job_status: string;
  other_user_id: string;
  other_user_name: string;
  last_message_seq: number | null;
  last_message_preview: string | null;
  last_message_at: string | null;
  last_message_sender_id: string | null;
  my_last_read_seq: number;
  other_last_read_seq: number;
  unread_count: number;
  created_at: string;
}

function normalizeInboxRow(row: RawInboxRow): ChatConversationSummary {
  return {
    id: String(row.id),
    job_id: String(row.job_id),
    job_title: String(row.job_title || "Service job"),
    job_status: String(row.job_status || "Assigned") as JobStatus,
    other_user_id: String(row.other_user_id),
    other_user_name: String(row.other_user_name || "User"),
    last_message_seq:
      row.last_message_seq !== null && row.last_message_seq !== undefined
        ? Number(row.last_message_seq)
        : null,
    last_message_preview:
      row.last_message_preview !== null && row.last_message_preview !== undefined
        ? String(row.last_message_preview)
        : null,
    last_message_at: row.last_message_at ? String(row.last_message_at) : null,
    last_message_sender_id: row.last_message_sender_id
      ? String(row.last_message_sender_id)
      : null,
    my_last_read_seq: Number(row.my_last_read_seq ?? 0),
    other_last_read_seq: Number(row.other_last_read_seq ?? 0),
    unread_count: Number(row.unread_count ?? 0),
    created_at: String(row.created_at),
  };
}

function sortConversations(
  items: ChatConversationSummary[]
): ChatConversationSummary[] {
  return [...items].sort((a, b) => {
    const seqA = a.last_message_seq ?? -1;
    const seqB = b.last_message_seq ?? -1;
    if (seqA !== seqB) return seqB - seqA;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
}

export function useInbox(
  userId: string,
  activeConversationId: string | null = null
) {
  const [conversations, setConversations] = useState<ChatConversationSummary[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeConvRef = useRef<string | null>(activeConversationId);
  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const loadFirstPage = useCallback(async () => {
    if (!userId) return;
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("my_conversations", {
        p_limit: CHAT_INBOX_PAGE_SIZE,
        p_before_seq: null,
      });

      if (rpcErr) {
        throw rpcErr;
      }

      const rows = Array.isArray(data)
        ? (data as RawInboxRow[]).map(normalizeInboxRow)
        : [];

      setConversations(sortConversations(rows));
      setHasMore(rows.length >= CHAT_INBOX_PAGE_SIZE);
    } catch (err) {
      setError(mapChatError(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    await loadFirstPage();
  }, [loadFirstPage]);

  const loadMore = useCallback(async () => {
    if (!userId || loadingMore || !hasMore || conversations.length === 0) {
      return;
    }

    const lastWithSeq = [...conversations]
      .reverse()
      .find((c) => c.last_message_seq !== null);
    const beforeSeq = lastWithSeq?.last_message_seq ?? 0;

    setLoadingMore(true);
    try {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc("my_conversations", {
        p_limit: CHAT_INBOX_PAGE_SIZE,
        p_before_seq: beforeSeq,
      });
      if (rpcErr) throw rpcErr;

      const rows = Array.isArray(data)
        ? (data as RawInboxRow[]).map(normalizeInboxRow)
        : [];

      setConversations((prev) => {
        const byId = new Map<string, ChatConversationSummary>();
        for (const item of prev) byId.set(item.id, item);
        for (const item of rows) byId.set(item.id, item);
        return sortConversations(Array.from(byId.values()));
      });
      setHasMore(rows.length >= CHAT_INBOX_PAGE_SIZE);
    } catch {
      // Keep existing list on pagination error
    } finally {
      setLoadingMore(false);
    }
  }, [userId, loadingMore, hasMore, conversations]);

  const markLocalRead = useCallback((conversationId: string, readSeq: number) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              my_last_read_seq: Math.max(c.my_last_read_seq, readSeq),
              unread_count: 0,
            }
          : c
      )
    );
  }, []);

  const updateLocalSummary = useCallback(
    (
      conversationId: string,
      patch: Partial<
        Pick<
          ChatConversationSummary,
          | "last_message_seq"
          | "last_message_preview"
          | "last_message_at"
          | "last_message_sender_id"
          | "job_status"
        >
      >
    ) => {
      setConversations((prev) =>
        sortConversations(
          prev.map((c) => (c.id === conversationId ? { ...c, ...patch } : c))
        )
      );
    },
    []
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();
    let channel: ReturnType<typeof createPrivateInboxChannel> | null = null;

    const initialTimer = setTimeout(() => {
      if (active) {
        void loadFirstPage();
      }
    }, 0);

    const stopAuthRefresh = subscribeRealtimeAuthRefresh(supabase, () => {
      if (channel) {
        void supabase.removeChannel(channel);
      }
    });

    const setupChannel = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;

      channel = createPrivateInboxChannel(supabase, userId);
      channel
        .on("broadcast", { event: "inbox_message" }, (msg) => {
          if (!active) return;
          const payload = (msg?.payload ?? msg) as {
            conversation_id?: string;
            sender_id?: string;
            preview?: string;
            seq?: number;
            created_at?: string;
          };
          const convId = payload.conversation_id
            ? String(payload.conversation_id)
            : null;
          if (!convId) return;

          const seq = Number(payload.seq ?? 0);
          const senderId = payload.sender_id ? String(payload.sender_id) : null;
          const preview =
            payload.preview !== undefined ? String(payload.preview) : "";
          const createdAt = payload.created_at
            ? String(payload.created_at)
            : new Date().toISOString();

          let found = false;
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === convId);
            if (!exists) {
              return prev;
            }
            found = true;
            const isViewing = activeConvRef.current === convId;
            return sortConversations(
              prev.map((c) => {
                if (c.id !== convId) return c;
                if (c.last_message_seq !== null && seq <= c.last_message_seq) {
                  return c;
                }
                const shouldIncrement =
                  senderId !== userId && !isViewing && seq > c.my_last_read_seq;
                return {
                  ...c,
                  last_message_seq: seq,
                  last_message_preview: preview,
                  last_message_at: createdAt,
                  last_message_sender_id: senderId,
                  unread_count: shouldIncrement
                    ? c.unread_count + 1
                    : c.unread_count,
                };
              })
            );
          });

          if (!found) {
            void loadFirstPage();
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && active) {
            void loadFirstPage();
          }
        });
    };

    void setupChannel();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void loadFirstPage();
      }
    };
    const handleOnline = () => {
      void loadFirstPage();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("online", handleOnline);

    return () => {
      active = false;
      clearTimeout(initialTimer);
      stopAuthRefresh();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("online", handleOnline);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [userId, loadFirstPage]);

  const totalUnread = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unread_count, 0),
    [conversations]
  );

  return {
    conversations,
    loading,
    loadingMore,
    hasMore,
    error,
    totalUnread,
    loadMore,
    refresh,
    markLocalRead,
    updateLocalSummary,
  };
}
