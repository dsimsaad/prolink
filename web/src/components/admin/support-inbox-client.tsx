"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Loader2,
  MessageSquarePlus,
  Pencil,
  RefreshCw,
  Reply,
  RotateCcw,
  Search,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import { usePortalViewer } from "@/components/shell/shell-context";
import {
  adminUndoResolveSupportThread,
  deleteSupportMessage,
  editSupportMessage,
  fetchAdminSupportThreads,
  fetchSupportMessages,
  mapSupportMessage,
  markSupportThreadRead,
  resolveSupportThread,
  sendAdminSupportReply,
} from "@/lib/support/queries";
import type {
  AdminSupportThreadSummary,
  SupportMessage,
  SupportThreadStatus,
} from "@/lib/support/types";
import { cn } from "@/components/ui/cn";
import { CountBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

type ThreadFilter = "open" | "resolved" | "all";

function formatShortTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function SupportInboxClient() {
  const { userId, refreshUnreadSupport } = usePortalViewer();
  const { toast } = useToast();

  const [threads, setThreads] = useState<AdminSupportThreadSummary[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<ThreadFilter>("open");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyDraft, setReplyDraft] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<SupportMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<SupportMessage | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const selectedThreadIdRef = useRef<string | null>(selectedThreadId);
  useEffect(() => {
    selectedThreadIdRef.current = selectedThreadId;
  }, [selectedThreadId]);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const replyInputRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior, block: "end" });
    });
  }, []);

  const loadThreads = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoadingThreads(true);
      } else {
        setRefreshing(true);
      }
      const supabase = createClient();
      try {
        const list = await fetchAdminSupportThreads(supabase, "all");
        setThreads(list);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load live support threads."
        );
      } finally {
        setLoadingThreads(false);
        setRefreshing(false);
      }
    },
    []
  );

  const loadThreadMessages = useCallback(
    async (threadId: string, markRead: boolean) => {
      setLoadingMessages(true);
      const supabase = createClient();
      try {
        const list = await fetchSupportMessages(supabase, threadId);
        if (selectedThreadIdRef.current === threadId) {
          setMessages(list);
        }
        if (markRead) {
          await markSupportThreadRead(supabase, threadId);
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId ? { ...t, unread_count: 0 } : t
            )
          );
          refreshUnreadSupport();
        }
      } catch (err) {
        toast({
          title: "Could not load messages",
          description:
            err instanceof Error ? err.message : "Please try again.",
          tone: "error",
        });
      } finally {
        if (selectedThreadIdRef.current === threadId) {
          setLoadingMessages(false);
          scrollToBottom("auto");
        }
      }
    },
    [refreshUnreadSupport, scrollToBottom, toast]
  );

  // Initial load
  useEffect(() => {
    const timer = setTimeout(() => {
      void loadThreads();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadThreads]);

  // Tab counts across all threads
  const counts = useMemo(() => {
    let open = 0;
    let resolved = 0;
    for (const thread of threads) {
      if (thread.status === "open") open += 1;
      else resolved += 1;
    }
    return { open, resolved, all: threads.length };
  }, [threads]);

  const tabItems: TabItem<ThreadFilter>[] = useMemo(
    () => [
      { key: "open", label: "Open", count: counts.open },
      { key: "resolved", label: "Resolved", count: counts.resolved },
      { key: "all", label: "All", count: counts.all },
    ],
    [counts]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((thread) => {
      if (filter !== "all" && thread.status !== filter) return false;
      if (!q) return true;
      return (
        thread.user_name.toLowerCase().includes(q) ||
        thread.user_email.toLowerCase().includes(q) ||
        (thread.last_message_preview ?? "").toLowerCase().includes(q) ||
        thread.portal.toLowerCase().includes(q)
      );
    });
  }, [threads, filter, searchQuery]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedThreadId) ?? null,
    [threads, selectedThreadId]
  );

  const messagesById = useMemo(() => {
    const map = new Map<string, SupportMessage>();
    for (const msg of messages) {
      map.set(msg.id, msg);
    }
    return map;
  }, [messages]);

  // Auto-select first matching thread on initial load when none is selected
  useEffect(() => {
    if (loadingThreads || selectedThreadId) return;
    const first = filteredThreads[0];
    if (!first) return;
    const timer = setTimeout(() => {
      setSelectedThreadId(first.id);
      void loadThreadMessages(first.id, first.unread_count > 0);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadingThreads, selectedThreadId, filteredThreads, loadThreadMessages]);

  // Realtime updates for admin inbox (threads + messages)
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleReloadThreads = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        if (active) void loadThreads({ silent: true });
      }, 200);
    };

    const connect = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;

      channel = supabase
        .channel(`admin-support-inbox-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_threads",
          },
          () => {
            if (!active) return;
            scheduleReloadThreads();
            refreshUnreadSupport();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_messages",
          },
          (payload) => {
            if (!active) return;
            scheduleReloadThreads();

            if (payload.eventType === "INSERT" && payload.new) {
              const incoming = mapSupportMessage(
                payload.new as Record<string, unknown>
              );
              if (incoming.thread_id === selectedThreadIdRef.current) {
                setMessages((prev) =>
                  prev.some((m) => m.id === incoming.id)
                    ? prev
                    : [...prev, incoming]
                );
                scrollToBottom("smooth");
                if (incoming.sender_role === "user") {
                  void markSupportThreadRead(supabase, incoming.thread_id).then(
                    () => {
                      refreshUnreadSupport();
                    }
                  );
                }
              } else {
                refreshUnreadSupport();
              }
            } else if (payload.eventType === "UPDATE" && payload.new) {
              const updated = mapSupportMessage(
                payload.new as Record<string, unknown>
              );
              if (updated.thread_id === selectedThreadIdRef.current) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === updated.id ? updated : m))
                );
              }
              refreshUnreadSupport();
            } else if (payload.eventType === "DELETE" && payload.old) {
              const oldRow = payload.old as Record<string, unknown>;
              const deletedId = String(oldRow.id ?? "");
              const oldThreadId = String(oldRow.thread_id ?? "");
              if (
                deletedId &&
                (!oldThreadId || oldThreadId === selectedThreadIdRef.current)
              ) {
                setMessages((prev) => prev.filter((m) => m.id !== deletedId));
              }
              refreshUnreadSupport();
            }
          }
        )
        .subscribe();
    };

    void connect();
    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
    });

    return () => {
      active = false;
      stopAuth();
      if (reloadTimer) clearTimeout(reloadTimer);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [userId, loadThreads, refreshUnreadSupport, scrollToBottom]);

  function handleSelectThread(thread: AdminSupportThreadSummary) {
    setSelectedThreadId(thread.id);
    setMobileShowDetail(true);
    setReplyDraft("");
    setReplyingTo(null);
    setEditingMessage(null);
    setConfirmDeleteId(null);
    void loadThreadMessages(thread.id, thread.unread_count > 0);
  }

  function startReply(msg: SupportMessage) {
    setEditingMessage(null);
    setConfirmDeleteId(null);
    setReplyingTo(msg);
    requestAnimationFrame(() => replyInputRef.current?.focus());
  }

  function startEdit(msg: SupportMessage) {
    setReplyingTo(null);
    setConfirmDeleteId(null);
    setEditingMessage(msg);
    setReplyDraft(msg.body);
    requestAnimationFrame(() => replyInputRef.current?.focus());
  }

  function cancelComposerContext() {
    if (editingMessage) {
      setEditingMessage(null);
      setReplyDraft("");
    }
    setReplyingTo(null);
  }

  async function handleSendReply() {
    if (!selectedThread || selectedThread.status !== "open") return;
    const clean = replyDraft.trim();
    if (!clean || sendingReply) return;

    setSendingReply(true);
    const supabase = createClient();
    try {
      if (editingMessage) {
        if (clean === editingMessage.body.trim()) {
          setEditingMessage(null);
          setReplyDraft("");
          setSendingReply(false);
          return;
        }
        const editedAt = await editSupportMessage(
          supabase,
          editingMessage.id,
          clean
        );
        const targetId = editingMessage.id;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetId ? { ...m, body: clean, edited_at: editedAt } : m
          )
        );
        setEditingMessage(null);
        setReplyDraft("");
        void loadThreads({ silent: true });
      } else {
        const replyId = replyingTo?.id ?? null;
        const result = await sendAdminSupportReply(
          supabase,
          selectedThread.id,
          clean,
          replyId
        );
        setReplyDraft("");
        setReplyingTo(null);
        const optimistic: SupportMessage = {
          id: result.message_id,
          thread_id: selectedThread.id,
          sender_id: userId,
          sender_role: "admin",
          kind: "message",
          reply_to_message_id: replyId,
          body: clean,
          edited_at: null,
          deleted_at: null,
          created_at: result.created_at,
        };
        setMessages((prev) =>
          prev.some((m) => m.id === optimistic.id) ? prev : [...prev, optimistic]
        );
        setThreads((prev) =>
          prev.map((t) =>
            t.id === selectedThread.id
              ? {
                  ...t,
                  last_message_at: result.created_at,
                  last_message_preview: clean.slice(0, 140),
                  last_message_sender_role: "admin",
                  unread_count: 0,
                  message_count: t.message_count + 1,
                }
              : t
          )
        );
        refreshUnreadSupport();
        scrollToBottom("smooth");
        replyInputRef.current?.focus();
      }
    } catch (err) {
      toast({
        title: editingMessage ? "Edit failed" : "Reply failed",
        description:
          err instanceof Error ? err.message : "Could not send support reply.",
        tone: "error",
      });
    } finally {
      setSendingReply(false);
    }
  }

  function handleReplySubmit(e: FormEvent) {
    e.preventDefault();
    void handleSendReply();
  }

  function handleReplyKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      if (editingMessage || replyingTo) {
        e.preventDefault();
        cancelComposerContext();
      }
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSendReply();
    }
  }

  async function handleDeleteMessage(messageId: string) {
    if (deletingId) return;
    setDeletingId(messageId);
    const supabase = createClient();
    try {
      const deletedAt = await deleteSupportMessage(supabase, messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, body: "This message was deleted", deleted_at: deletedAt }
            : m
        )
      );
      if (editingMessage?.id === messageId) {
        setEditingMessage(null);
        setReplyDraft("");
      }
      if (replyingTo?.id === messageId) {
        setReplyingTo(null);
      }
      setConfirmDeleteId(null);
      void loadThreads({ silent: true });
    } catch (err) {
      toast({
        title: "Delete failed",
        description:
          err instanceof Error ? err.message : "Could not delete message.",
        tone: "error",
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleAdminResolve(thread: AdminSupportThreadSummary) {
    if (thread.status !== "open" || resolvingId || undoingId) return;
    setResolvingId(thread.id);
    const supabase = createClient();
    try {
      await resolveSupportThread(supabase, thread.id);
      const nowIso = new Date().toISOString();
      setReplyingTo(null);
      setEditingMessage(null);
      setConfirmDeleteId(null);
      setReplyDraft("");
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? {
                ...t,
                status: "resolved" as SupportThreadStatus,
                resolved_at: nowIso,
                resolved_by_role: "admin",
                last_message_at: nowIso,
                last_message_preview:
                  "Marked resolved — awaiting user confirmation",
                last_message_sender_role: "admin",
                unread_count: 0,
              }
            : t
        )
      );
      await Promise.all([
        loadThreadMessages(thread.id, false),
        loadThreads({ silent: true }),
      ]);
      refreshUnreadSupport();
      toast({
        title: "Resolution prompt sent",
        description:
          "The user can now confirm the issue is resolved or continue chatting.",
        tone: "success",
      });
    } catch (err) {
      toast({
        title: "Could not mark resolved",
        description:
          err instanceof Error ? err.message : "Please try again.",
        tone: "error",
      });
    } finally {
      setResolvingId(null);
    }
  }

  async function handleUndoResolve(thread: AdminSupportThreadSummary) {
    if (
      thread.status !== "resolved" ||
      thread.user_hidden_at ||
      undoingId ||
      resolvingId
    ) {
      return;
    }
    setUndoingId(thread.id);
    const supabase = createClient();
    try {
      await adminUndoResolveSupportThread(supabase, thread.id);
      setThreads((prev) =>
        prev.map((t) =>
          t.id === thread.id
            ? {
                ...t,
                status: "open" as SupportThreadStatus,
                resolved_at: null,
                resolved_by_role: null,
              }
            : t
        )
      );
      await Promise.all([
        loadThreadMessages(thread.id, false),
        loadThreads({ silent: true }),
      ]);
      refreshUnreadSupport();
      toast({
        title: "Resolution undone",
        description: "The conversation is open again.",
        tone: "success",
      });
    } catch (err) {
      toast({
        title: "Could not undo resolution",
        description:
          err instanceof Error ? err.message : "Please try again.",
        tone: "error",
      });
    } finally {
      setUndoingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <InlineAlert tone="danger" role="alert" title="Support Inbox Error">
          {error}
        </InlineAlert>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          items={tabItems}
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setMobileShowDetail(false);
          }}
          ariaLabel="Support conversation status"
          accent="primary"
        />

        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => void loadThreads({ silent: true })}
          icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Refresh
        </Button>
      </div>

      <Card padding="none" className="overflow-hidden">
        <div className="grid min-h-[560px] lg:h-[calc(100vh-16rem)] lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Left Pane: Thread List */}
          <div
            className={cn(
              "flex min-h-0 flex-col border-b border-[var(--border)] lg:border-b-0 lg:border-e",
              mobileShowDetail ? "hidden lg:flex" : "flex"
            )}
          >
            <div className="border-b border-[var(--border)] p-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search user name, email, or message..."
                  aria-label="Search support conversations"
                  className="h-9 w-full rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/60 pe-3.5 ps-9 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:bg-[var(--surface)] focus:outline-none"
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 divide-y divide-[var(--border)] overflow-y-auto">
              {loadingThreads ? (
                <div className="flex h-48 items-center justify-center text-sm text-[var(--text-muted)]">
                  <Loader2
                    className="me-2 h-4 w-4 animate-spin text-[var(--brand)]"
                    aria-hidden="true"
                  />
                  Loading conversations...
                </div>
              ) : filteredThreads.length === 0 ? (
                <div className="flex h-60 flex-col items-center justify-center px-6 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <Headphones className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                    No {filter === "all" ? "" : `${filter} `}conversations
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {searchQuery
                      ? "No conversations match your search."
                      : "Customer and professional support chats will appear here in real time."}
                  </p>
                </div>
              ) : (
                filteredThreads.map((thread) => {
                  const selected = thread.id === selectedThreadId;
                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => handleSelectThread(thread)}
                      className={cn(
                        "flex w-full flex-col gap-1.5 px-4 py-3.5 text-start transition-colors hover:bg-[var(--surface-muted)]/70",
                        selected &&
                          "bg-[var(--brand-soft)]/70 hover:bg-[var(--brand-soft)]/80"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-[var(--text)]">
                              {thread.user_name}
                            </span>
                            <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--text-muted)]">
                              {thread.portal}
                            </span>
                          </div>
                          {thread.user_email && (
                            <p className="truncate text-xs text-[var(--text-muted)]">
                              {thread.user_email}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-muted)]">
                          {formatShortTime(thread.last_message_at)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 flex-1 truncate text-xs text-[var(--text-muted)]">
                          {thread.last_message_sender_role === "admin"
                            ? "You: "
                            : ""}
                          {thread.last_message_preview || "No messages yet"}
                        </p>
                        {thread.unread_count > 0 && (
                          <CountBadge
                            count={thread.unread_count}
                            label={`${thread.unread_count} unread messages`}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <StatusChip
                          status={thread.status}
                          label={
                            thread.status === "open" ? "Open" : "Resolved"
                          }
                        />
                        {thread.status === "resolved" && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                            <Archive
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            {thread.user_hidden_at
                              ? "Confirmed & cleared by user"
                              : "Awaiting user confirmation"}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Pane: Conversation Transcript & Reply */}
          <div
            className={cn(
              "flex min-h-0 flex-col bg-[var(--surface)]",
              mobileShowDetail ? "flex" : "hidden lg:flex"
            )}
          >
            {!selectedThread ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Headphones className="h-6 w-6" aria-hidden="true" />
                </div>
                <p className="mt-3 text-base font-semibold text-[var(--text)]">
                  Select a support conversation
                </p>
                <p className="mt-1 max-w-sm text-sm text-[var(--text-muted)]">
                  Choose a thread from the left to read messages, reply in real
                  time, or review resolved support records.
                </p>
              </div>
            ) : (
              <>
                {/* Conversation Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-tint)] px-4 py-3.5 sm:px-5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMobileShowDetail(false)}
                      aria-label="Back to support conversations"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] lg:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-semibold text-[var(--text)] sm:text-base">
                          {selectedThread.user_name}
                        </h2>
                        <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--text-muted)]">
                          {selectedThread.portal}
                        </span>
                        <StatusChip
                          status={selectedThread.status}
                          label={
                            selectedThread.status === "open"
                              ? "Open"
                              : "Resolved"
                          }
                        />
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        {selectedThread.user_email || selectedThread.user_id}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(
                        selectedThread.user_email || selectedThread.user_name
                      )}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] transition-colors hover:border-[var(--brand-soft-border)] hover:text-[var(--brand)]"
                    >
                      <span>View user</span>
                      <ExternalLink
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </Link>

                    {selectedThread.status === "open" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={resolvingId === selectedThread.id}
                        disabled={Boolean(resolvingId || undoingId)}
                        icon={
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-[var(--success)]"
                            aria-hidden="true"
                          />
                        }
                        onClick={() => void handleAdminResolve(selectedThread)}
                      >
                        Mark resolved
                      </Button>
                    ) : !selectedThread.user_hidden_at ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={undoingId === selectedThread.id}
                        disabled={Boolean(undoingId || resolvingId)}
                        icon={
                          <RotateCcw
                            className="h-3.5 w-3.5 text-[var(--brand)]"
                            aria-hidden="true"
                          />
                        }
                        onClick={() => void handleUndoResolve(selectedThread)}
                      >
                        Undo resolved
                      </Button>
                    ) : null}
                  </div>
                </div>

                {/* Transcript */}
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
                  {loadingMessages ? (
                    <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
                      <Loader2
                        className="me-2 h-4 w-4 animate-spin text-[var(--brand)]"
                        aria-hidden="true"
                      />
                      Loading messages...
                    </div>
                  ) : messages.length === 0 ? (
                    <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                      No messages in this conversation yet.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      if (msg.kind === "resolution_prompt") {
                        return (
                          <div
                            key={msg.id}
                            className="flex flex-col items-center py-1"
                          >
                            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--success-border)] bg-[var(--success-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--success)]">
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Resolution confirmation sent to user</span>
                            </div>
                            <span className="mt-1 text-[11px] tabular-nums text-[var(--text-muted)]">
                              {formatDateTime(msg.created_at)}
                            </span>
                          </div>
                        );
                      }

                      if (msg.kind === "resolution_continued") {
                        return (
                          <div
                            key={msg.id}
                            className="flex flex-col items-center py-1"
                          >
                            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--brand)]">
                              <MessageSquarePlus
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Chat continued by user</span>
                            </div>
                            <span className="mt-1 text-[11px] tabular-nums text-[var(--text-muted)]">
                              {formatDateTime(msg.created_at)}
                            </span>
                          </div>
                        );
                      }

                      const isAdmin = msg.sender_role === "admin";
                      const isOwnAdminMsg = isAdmin && msg.sender_id === userId;
                      const isDeleted = Boolean(msg.deleted_at);
                      const replyTarget = msg.reply_to_message_id
                        ? messagesById.get(msg.reply_to_message_id)
                        : undefined;
                      const canActOnThread = selectedThread.status === "open";

                      return (
                        <div
                          key={msg.id}
                          className={cn(
                            "group flex flex-col",
                            isAdmin ? "items-end" : "items-start"
                          )}
                        >
                          <span className="mb-1 px-1 text-[11px] font-medium text-[var(--text-muted)]">
                            {isAdmin
                              ? "ProLink Admin"
                              : selectedThread.user_name}
                          </span>

                          {isDeleted ? (
                            <div className="max-w-[78%] rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/50 px-4 py-2 text-xs italic text-[var(--text-muted)]">
                              This message was deleted
                            </div>
                          ) : (
                            <div
                              className={cn(
                                "max-w-[78%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                                isAdmin
                                  ? "rounded-ee-sm bg-[var(--brand)] text-white"
                                  : "rounded-es-sm border border-[var(--border)] bg-[var(--surface-tint)] text-[var(--text)]"
                              )}
                            >
                              {replyTarget && (
                                <div
                                  className={cn(
                                    "mb-1.5 rounded-lg border-s-2 px-2.5 py-1 text-xs",
                                    isAdmin
                                      ? "border-white/70 bg-white/15 text-white/90"
                                      : "border-[var(--brand)] bg-[var(--surface)] text-[var(--text-muted)]"
                                  )}
                                >
                                  <p className="font-semibold">
                                    {replyTarget.sender_role === "admin"
                                      ? "ProLink Admin"
                                      : selectedThread.user_name}
                                  </p>
                                  <p className="truncate">
                                    {replyTarget.deleted_at
                                      ? "This message was deleted"
                                      : replyTarget.body}
                                  </p>
                                </div>
                              )}
                              {msg.body}
                            </div>
                          )}

                          <div
                            className={cn(
                              "mt-1 flex flex-wrap items-center gap-2 px-1",
                              isAdmin ? "justify-end" : "justify-start"
                            )}
                          >
                            <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                              {formatDateTime(msg.created_at)}
                              {msg.edited_at && !isDeleted ? " · Edited" : ""}
                            </span>

                            {!isDeleted && canActOnThread && (
                              <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => startReply(msg)}
                                  title="Reply"
                                  aria-label="Reply to message"
                                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                                >
                                  <Reply
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>

                                {isOwnAdminMsg && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startEdit(msg)}
                                      title="Edit message"
                                      aria-label="Edit message"
                                      className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                                    >
                                      <Pencil
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                    </button>

                                    {confirmDeleteId === msg.id ? (
                                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--danger-border)] bg-[var(--danger-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--danger)]">
                                        <span>Delete?</span>
                                        <button
                                          type="button"
                                          disabled={deletingId === msg.id}
                                          onClick={() =>
                                            void handleDeleteMessage(msg.id)
                                          }
                                          className="font-bold underline disabled:opacity-50"
                                        >
                                          Yes
                                        </button>
                                        <button
                                          type="button"
                                          disabled={deletingId === msg.id}
                                          onClick={() =>
                                            setConfirmDeleteId(null)
                                          }
                                          className="text-[var(--text-muted)] hover:text-[var(--text)]"
                                        >
                                          No
                                        </button>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteId(msg.id)
                                        }
                                        title="Delete message"
                                        aria-label="Delete message"
                                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                      >
                                        <Trash2
                                          className="h-3.5 w-3.5"
                                          aria-hidden="true"
                                        />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Footer: Composer (open) OR Archived Record Banner (resolved) */}
                {selectedThread.status === "open" ? (
                  <form
                    onSubmit={handleReplySubmit}
                    className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] p-3.5 sm:px-5"
                  >
                    {(editingMessage || replyingTo) && (
                      <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--brand-soft-border)] bg-[var(--surface-tint)] px-3 py-2 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[var(--brand)]">
                            {editingMessage
                              ? "Editing message"
                              : `Replying to ${
                                  replyingTo?.sender_role === "admin"
                                    ? "ProLink Admin"
                                    : selectedThread.user_name
                                }`}
                          </p>
                          <p className="truncate text-[var(--text-muted)]">
                            {editingMessage
                              ? editingMessage.body
                              : replyingTo?.body}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={cancelComposerContext}
                          aria-label="Cancel"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-end gap-2.5">
                      <textarea
                        ref={replyInputRef}
                        rows={2}
                        maxLength={2000}
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        onKeyDown={handleReplyKeyDown}
                        placeholder={
                          editingMessage
                            ? "Edit your message..."
                            : `Reply to ${selectedThread.user_name}...`
                        }
                        aria-label={
                          editingMessage
                            ? "Edit your support message"
                            : `Reply to ${selectedThread.user_name}`
                        }
                        disabled={sendingReply}
                        className="max-h-32 min-h-[48px] flex-1 resize-none rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/50 px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:bg-[var(--surface)] focus:outline-none disabled:opacity-60"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        loading={sendingReply}
                        disabled={sendingReply || !replyDraft.trim()}
                        icon={
                          <SendHorizontal
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        }
                      >
                        {editingMessage ? "Save" : "Send"}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-tint)] px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text)]">
                        <Archive
                          className="h-3.5 w-3.5 text-[var(--success)]"
                          aria-hidden="true"
                        />
                        Marked resolved
                        {selectedThread.resolved_by_role === "user"
                          ? ` by ${selectedThread.portal}`
                          : " by admin"}
                        {selectedThread.resolved_at
                          ? ` on ${formatDateTime(selectedThread.resolved_at)}`
                          : ""}
                        .
                      </span>
                      <span>
                        {selectedThread.user_hidden_at
                          ? "Confirmed & cleared from user side; saved here for support records."
                          : "Awaiting user confirmation — click Undo resolved to reopen, or wait for the user."}
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
