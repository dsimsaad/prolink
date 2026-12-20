"use client";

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
  CheckCircle2,
  Loader2,
  MessageCircle,
  Pencil,
  Reply,
  SendHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import {
  deleteSupportMessage,
  editSupportMessage,
  fetchActiveUserSupportThread,
  fetchSupportMessages,
  fetchUserUnreadSupportCount,
  mapSupportMessage,
  markSupportThreadRead,
  reopenSupportThread,
  resolveSupportThread,
  sendUserSupportMessage,
} from "@/lib/support/queries";
import type {
  SupportMessage,
  SupportPortal,
  SupportThread,
} from "@/lib/support/types";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useToast } from "@/components/ui/toast";
import { DeleteMessageDialog } from "@/components/chat/delete-message-dialog";

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function SupportChatWidget({
  portal,
  userId,
  hidden = false,
  initialOpen = false,
}: {
  portal: SupportPortal;
  userId: string;
  hidden?: boolean;
  initialOpen?: boolean;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(initialOpen);
  const [thread, setThread] = useState<SupportThread | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [replyingTo, setReplyingTo] = useState<SupportMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<SupportMessage | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const threadId = thread?.id ?? null;
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior, block: "end" });
    });
  }, []);

  const loadState = useCallback(
    async (options?: { markReadIfOpen?: boolean; forceFull?: boolean }) => {
      if (!userId) return;
      const supabase = createClient();
      const shouldLoadThread = Boolean(options?.forceFull || openRef.current);
      try {
        if (!shouldLoadThread) {
          const unread = await fetchUserUnreadSupportCount(supabase);
          setUnreadCount(unread);
          setError(null);
          return;
        }

        const [activeThread, unread] = await Promise.all([
          fetchActiveUserSupportThread(supabase, userId),
          fetchUserUnreadSupportCount(supabase),
        ]);

        setThread(activeThread);
        if (activeThread) {
          const list = await fetchSupportMessages(supabase, activeThread.id);
          setMessages(list);
          if (options?.markReadIfOpen && openRef.current && unread > 0) {
            await markSupportThreadRead(supabase, activeThread.id);
            setUnreadCount(0);
          } else {
            setUnreadCount(unread);
          }
        } else {
          setMessages([]);
          setUnreadCount(0);
        }
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load support conversation."
        );
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  // Initial load + visibility refresh
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void loadState({ markReadIfOpen: openRef.current });
      }
    }, 0);

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && active) {
        void loadState({ markReadIfOpen: openRef.current });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [userId, loadState]);

  // Realtime subscription to the user's threads (detects new replies & resets even when closed)
  useEffect(() => {
    if (!userId) return;
    let active = true;
    const supabase = createClient();
    let threadChannel: ReturnType<typeof supabase.channel> | null = null;
    let reloadTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;

      threadChannel = supabase
        .channel(`support-user-thread-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_threads",
            filter: `user_id=eq.${userId}`,
          },
          () => {
            if (!active) return;
            if (reloadTimer) clearTimeout(reloadTimer);
            reloadTimer = setTimeout(() => {
              if (active) {
                void loadState({ markReadIfOpen: openRef.current });
              }
            }, 250);
          }
        )
        .subscribe();
    };

    void connect();
    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      if (threadChannel) {
        void supabase.removeChannel(threadChannel);
        threadChannel = null;
      }
    });

    return () => {
      active = false;
      if (reloadTimer) clearTimeout(reloadTimer);
      stopAuth();
      if (threadChannel) {
        void supabase.removeChannel(threadChannel);
      }
    };
  }, [userId, loadState]);

  // Realtime subscription to messages for the active thread (only while drawer is open)
  useEffect(() => {
    if (!userId || !threadId || !open) return;
    let active = true;
    const supabase = createClient();
    let msgChannel: ReturnType<typeof supabase.channel> | null = null;

    const connect = async () => {
      await ensureRealtimeAuth(supabase);
      if (!active) return;

      msgChannel = supabase
        .channel(`support-user-messages-${threadId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "support_messages",
            filter: `thread_id=eq.${threadId}`,
          },
          (payload) => {
            if (!active) return;

            if (payload.eventType === "INSERT" && payload.new) {
              const incoming = mapSupportMessage(
                payload.new as Record<string, unknown>
              );
              setMessages((prev) =>
                prev.some((m) => m.id === incoming.id)
                  ? prev
                  : [...prev, incoming]
              );
              if (incoming.sender_role === "admin") {
                if (openRef.current) {
                  setUnreadCount(0);
                  void markSupportThreadRead(supabase, threadId);
                } else {
                  void fetchUserUnreadSupportCount(supabase).then((count) => {
                    if (active) setUnreadCount(count);
                  });
                }
              }
            } else if (payload.eventType === "UPDATE" && payload.new) {
              const updated = mapSupportMessage(
                payload.new as Record<string, unknown>
              );
              setMessages((prev) =>
                prev.map((m) => (m.id === updated.id ? updated : m))
              );
              if (!openRef.current) {
                void fetchUserUnreadSupportCount(supabase).then((count) => {
                  if (active) setUnreadCount(count);
                });
              }
            } else if (payload.eventType === "DELETE" && payload.old) {
              const deletedId = String(
                (payload.old as Record<string, unknown>).id ?? ""
              );
              if (deletedId) {
                setMessages((prev) => prev.filter((m) => m.id !== deletedId));
              }
              if (!openRef.current) {
                void fetchUserUnreadSupportCount(supabase).then((count) => {
                  if (active) setUnreadCount(count);
                });
              }
            }
          }
        )
        .subscribe();
    };

    void connect();

    return () => {
      active = false;
      if (msgChannel) {
        void supabase.removeChannel(msgChannel);
      }
    };
  }, [userId, threadId, open]);

  // Load thread & messages immediately when drawer opens
  useEffect(() => {
    if (!open || !userId) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active) {
        void loadState({ markReadIfOpen: true, forceFull: true });
      }
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, userId, loadState]);

  // Mark read when opening modal, scroll to bottom on new messages, and handle Escape key
  useEffect(() => {
    if (!open) return;
    scrollToBottom("auto");
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    if (threadId && unreadCount > 0) {
      const supabase = createClient();
      void markSupportThreadRead(supabase, threadId).then(() => {
        setUnreadCount(0);
      });
    }

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        if (editingMessage) {
          setEditingMessage(null);
          setDraft("");
          return;
        }
        if (replyingTo) {
          setReplyingTo(null);
          return;
        }
        if (confirmDeleteId) {
          if (!deletingId) {
            setConfirmDeleteId(null);
          }
          return;
        }
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    open,
    threadId,
    unreadCount,
    scrollToBottom,
    editingMessage,
    replyingTo,
    confirmDeleteId,
    deletingId,
  ]);

  useEffect(() => {
    if (open && messages.length > 0 && !editingMessage) {
      scrollToBottom("smooth");
    }
  }, [open, messages.length, editingMessage, scrollToBottom]);

  const messagesById = useMemo(() => {
    const map = new Map<string, SupportMessage>();
    for (const msg of messages) {
      map.set(msg.id, msg);
    }
    return map;
  }, [messages]);

  function startReply(msg: SupportMessage) {
    setEditingMessage(null);
    setConfirmDeleteId(null);
    setReplyingTo(msg);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function startEdit(msg: SupportMessage) {
    setReplyingTo(null);
    setConfirmDeleteId(null);
    setEditingMessage(msg);
    setDraft(msg.body);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function cancelComposerContext() {
    if (editingMessage) {
      setEditingMessage(null);
      setDraft("");
    }
    setReplyingTo(null);
  }

  async function submitMessage() {
    const clean = draft.trim();
    if (!clean || sending) return;

    setSending(true);
    setError(null);
    const supabase = createClient();

    try {
      if (editingMessage) {
        if (clean === editingMessage.body.trim()) {
          setEditingMessage(null);
          setDraft("");
          setSending(false);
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
        setDraft("");
      } else {
        const replyId = replyingTo?.id ?? null;
        const result = await sendUserSupportMessage(
          supabase,
          clean,
          portal,
          replyId
        );
        setDraft("");
        setReplyingTo(null);

        const optimistic: SupportMessage = {
          id: result.message_id,
          thread_id: result.thread_id,
          sender_id: userId,
          sender_role: "user",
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
        if (!thread || thread.id !== result.thread_id) {
          await loadState({ markReadIfOpen: true, forceFull: true });
        }
        scrollToBottom("smooth");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send support message."
      );
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void submitMessage();
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitMessage();
    }
  }

  async function handleDeleteMessage(messageId: string) {
    if (deletingId) return;
    setDeletingId(messageId);
    setError(null);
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
        setDraft("");
      }
      if (replyingTo?.id === messageId) {
        setReplyingTo(null);
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete message."
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function handleConfirmResolve() {
    if (!threadId || resolving || reopening) return;
    setResolving(true);
    setError(null);
    const supabase = createClient();
    try {
      await resolveSupportThread(supabase, threadId);
      setThread(null);
      setMessages([]);
      setUnreadCount(0);
      setReplyingTo(null);
      setEditingMessage(null);
      setConfirmDeleteId(null);
      setDraft("");
      toast({
        title: "Conversation resolved",
        description:
          "Cleared from your view and saved to support records.",
        tone: "success",
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not mark conversation as resolved."
      );
    } finally {
      setResolving(false);
    }
  }

  async function handleContinueChat() {
    if (!threadId || reopening || resolving) return;
    setReopening(true);
    setError(null);
    const supabase = createClient();
    try {
      await reopenSupportThread(supabase, threadId);
      setThread((prev) =>
        prev
          ? {
              ...prev,
              status: "open",
              resolved_at: null,
              resolved_by_role: null,
            }
          : prev
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.kind === "resolution_prompt"
            ? { ...m, kind: "resolution_continued" }
            : m
        )
      );
      setUnreadCount(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reopen support conversation."
      );
    } finally {
      setReopening(false);
    }
  }

  let latestPromptId: string | null = null;
  for (const msg of messages) {
    if (msg.kind === "resolution_prompt") {
      latestPromptId = msg.id;
    }
  }

  if (hidden || !userId) {
    return null;
  }

  return (
    <>
      {open && (
        <section
          role="dialog"
          aria-label="ProLink Live Support"
          className="fixed bottom-36 end-4 sm:bottom-22 sm:end-6 z-40 flex h-[480px] max-h-[calc(100dvh-11rem)] w-[calc(100vw-2rem)] max-w-[380px] flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-popover)]"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-tint)] px-4 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--success)]"
                />
                <h2 className="truncate text-sm font-semibold text-[var(--text)]">
                  ProLink Live Support
                </h2>
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                Real-time help from our team
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close live support chat"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Messages Body */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {error && (
              <InlineAlert tone="danger" role="alert">
                {error}
              </InlineAlert>
            )}

            {loading ? (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                <Loader2
                  className="me-2 h-4 w-4 animate-spin text-[var(--brand)]"
                  aria-hidden="true"
                />
                Loading support chat...
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-3 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[var(--text)]">
                  How can we help?
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                  Send a message below and a ProLink admin will reply here in
                  real time. Unread replies appear as a counter on the support
                  bubble.
                </p>
              </div>
            ) : (
              <>
                {messages.map((msg) => {
                  if (msg.kind === "resolution_continued") {
                    return (
                      <div
                        key={msg.id}
                        className="flex flex-col items-center py-1"
                      >
                        <span className="rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-medium text-[var(--brand)]">
                          Chat continued
                        </span>
                      </div>
                    );
                  }

                  if (msg.kind === "resolution_prompt") {
                    const isActivePrompt =
                      thread?.status === "resolved" &&
                      msg.id === latestPromptId;
                    return (
                      <div key={msg.id} className="flex flex-col items-start">
                        <div className="w-full rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--surface-tint)] p-3.5 text-start">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)]">
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-[var(--success)]"
                              aria-hidden="true"
                            />
                            <span>ProLink Support</span>
                          </div>
                          <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[var(--text)]">
                            {msg.body}
                          </p>
                          {isActivePrompt ? (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                loading={resolving}
                                disabled={resolving || reopening}
                                onClick={() => void handleConfirmResolve()}
                              >
                                Issue resolved
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={reopening}
                                disabled={resolving || reopening}
                                onClick={() => void handleContinueChat()}
                              >
                                Continue chat
                              </Button>
                            </div>
                          ) : (
                            <p className="mt-2 text-[11px] font-medium text-[var(--text-muted)]">
                              Conversation continued
                            </p>
                          )}
                        </div>
                        <span className="mt-1 px-1 text-[10px] tabular-nums text-[var(--text-muted)]">
                          {formatMessageTime(msg.created_at)}
                        </span>
                      </div>
                    );
                  }

                  const isUser = msg.sender_role === "user";
                  const isDeleted = Boolean(msg.deleted_at);
                  const replyTarget = msg.reply_to_message_id
                    ? messagesById.get(msg.reply_to_message_id)
                    : undefined;

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        "group flex flex-col",
                        isUser ? "items-end" : "items-start"
                      )}
                    >
                      {!isUser && (
                        <span className="mb-1 px-1 text-[11px] font-medium text-[var(--text-muted)]">
                          ProLink Support
                        </span>
                      )}

                      {isDeleted ? (
                        <div className="max-w-[82%] rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/50 px-3.5 py-2 text-xs italic text-[var(--text-muted)]">
                          This message was deleted
                        </div>
                      ) : (
                        <div
                          className={cn(
                            "max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed",
                            isUser
                              ? "rounded-ee-sm bg-[var(--brand)] text-white"
                              : "rounded-es-sm border border-[var(--border)] bg-[var(--surface-tint)] text-[var(--text)]"
                          )}
                        >
                          {replyTarget && (
                            <div
                              className={cn(
                                "mb-1.5 rounded-lg border-s-2 px-2 py-1 text-[11px]",
                                isUser
                                  ? "border-white/70 bg-white/15 text-white/90"
                                  : "border-[var(--brand)] bg-[var(--surface)] text-[var(--text-muted)]"
                              )}
                            >
                              <p className="font-semibold">
                                {replyTarget.sender_role === "admin"
                                  ? "ProLink Support"
                                  : "You"}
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
                          isUser ? "justify-end" : "justify-start"
                        )}
                      >
                        <span className="text-[10px] tabular-nums text-[var(--text-muted)]">
                          {formatMessageTime(msg.created_at)}
                          {msg.edited_at && !isDeleted ? " · Edited" : ""}
                        </span>

                        {!isDeleted && (
                          <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => startReply(msg)}
                              title="Reply"
                              aria-label="Reply to message"
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                            >
                              <Reply className="h-3 w-3" aria-hidden="true" />
                            </button>

                            {isUser && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startEdit(msg)}
                                  title="Edit message"
                                  aria-label="Edit message"
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                                >
                                  <Pencil
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(msg.id)}
                                  title="Delete message"
                                  aria-label="Delete message"
                                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                                >
                                  <Trash2
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleFormSubmit}
            className="shrink-0 border-t border-[var(--border)] bg-[var(--surface)] p-3"
          >
            {(editingMessage || replyingTo) && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[var(--brand-soft-border)] bg-[var(--surface-tint)] px-3 py-1.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[var(--brand)]">
                    {editingMessage
                      ? "Editing message"
                      : `Replying to ${
                          replyingTo?.sender_role === "admin"
                            ? "ProLink Support"
                            : "yourself"
                        }`}
                  </p>
                  <p className="truncate text-[var(--text-muted)]">
                    {editingMessage ? editingMessage.body : replyingTo?.body}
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

            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                rows={1}
                maxLength={2000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder={
                  editingMessage
                    ? "Edit your message..."
                    : "Write a message to support..."
                }
                aria-label={
                  editingMessage
                    ? "Edit your support message"
                    : "Write a message to support"
                }
                disabled={sending || resolving}
                className="max-h-24 min-h-[40px] flex-1 resize-none rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--brand)] focus:bg-[var(--surface)] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={sending || resolving || !draft.trim()}
                aria-label={
                  editingMessage ? "Save edited message" : "Send support message"
                }
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-white shadow-xs transition-colors hover:bg-[var(--brand-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <SendHorizontal className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      <DeleteMessageDialog
        open={confirmDeleteId !== null}
        deleting={deletingId !== null}
        onCancel={() => {
          if (!deletingId) setConfirmDeleteId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteId) {
            void handleDeleteMessage(confirmDeleteId);
          }
        }}
      />

      {/* Floating Support Trigger Bubble */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          !open && unreadCount > 0
            ? `Open live support chat (${unreadCount} unread replies)`
            : open
              ? "Close live support chat"
              : "Open live support chat"
        }
        className="fixed bottom-20 end-4 sm:bottom-6 sm:end-6 z-40 inline-flex h-13 w-13 items-center justify-center rounded-full bg-[var(--brand)] text-white shadow-[var(--shadow-popover)] transition-transform duration-150 hover:scale-105 hover:bg-[var(--brand-hover)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
      >
        {open ? (
          <X className="h-6 w-6" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        )}
        {!open && unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -end-1 -top-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--secondary)] px-1.5 text-xs font-bold tabular-nums leading-none text-white shadow-xs"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
    </>
  );
}
