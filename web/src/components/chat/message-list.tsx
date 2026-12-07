"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  Check,
  CheckCheck,
  Clock,
  Lock,
  RotateCcw,
  ShieldAlert,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { isChatAudioMime } from "@/lib/chat/attachments";
import { CHAT_GROUPING_WINDOW_MS } from "@/lib/chat/config";
import { REACTION_EMOJIS } from "@/lib/chat/emoji";
import {
  formatChatDateSeparator,
  formatChatTime,
  getKarachiDayKey,
} from "@/lib/chat/format-time";
import { renderMessageText } from "@/lib/chat/render-text";
import type {
  ChatAttachment,
  ChatJobEvent,
  ChatMessage,
} from "@/lib/chat/types";
import { MessageToolbar } from "@/components/chat/message-toolbar";
import { VoiceMessagePlayer } from "@/components/chat/voice-message-player";

interface MessageListProps {
  messages: ChatMessage[];
  replyTargets: Record<string, ChatMessage>;
  jobEvents: ChatJobEvent[];
  signedUrls: Record<string, string>;
  userId: string;
  userName: string;
  otherUserName: string;
  otherOnline: boolean;
  otherLastReadSeq: number;
  otherTyping: boolean;
  isClosed: boolean;
  closedStatusLabel: string;
  isDisputed: boolean;
  loading: boolean;
  loadingOlder: boolean;
  hasOlder: boolean;
  jumpTargetId: string | null;
  onJumpDone: () => void;
  onLoadOlder: () => Promise<boolean>;
  onJumpToMessage: (messageId: string, seq?: number) => Promise<void>;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (messageId: string) => Promise<void>;
  onRetryFailed: (clientId: string) => void;
  onDiscardFailed: (clientId: string) => void;
  onReportMessage: (message: ChatMessage) => void;
  onOpenLightbox: (items: { attachment: ChatAttachment; url: string }[], index: number) => void;
  onVisibleLatestSeq: (seq: number) => void;
}

type TimelineEntry =
  | { kind: "date"; key: string; label: string }
  | { kind: "event"; key: string; event: ChatJobEvent }
  | {
      kind: "message";
      key: string;
      message: ChatMessage;
      showHeader: boolean;
    };

function formatSystemEventLabel(ev: ChatJobEvent): string {
  switch (ev.to_status) {
    case "Assigned":
      return `Offer accepted · ${formatChatTime(ev.at)}`;
    case "In progress":
      return `Work started · ${formatChatTime(ev.at)}`;
    case "Completed":
      return `Job completed · ${formatChatTime(ev.at)}`;
    case "Disputed":
      return `Job disputed · ${formatChatTime(ev.at)}`;
    case "Cancelled":
      return `Job cancelled · ${formatChatTime(ev.at)}`;
    case "Expired":
      return `Job expired · ${formatChatTime(ev.at)}`;
    default:
      return `${ev.to_status} · ${formatChatTime(ev.at)}`;
  }
}

export function MessageList({
  messages,
  replyTargets,
  jobEvents,
  signedUrls,
  userId,
  userName,
  otherUserName,
  otherOnline,
  otherLastReadSeq,
  otherTyping,
  isClosed,
  closedStatusLabel,
  isDisputed,
  loading,
  loadingOlder,
  hasOlder,
  jumpTargetId,
  onJumpDone,
  onLoadOlder,
  onJumpToMessage,
  onReact,
  onReply,
  onEdit,
  onDelete,
  onRetryFailed,
  onDiscardFailed,
  onReportMessage,
  onOpenLightbox,
  onVisibleLatestSeq,
}: MessageListProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Map<string, HTMLElement>>(new Map());
  const prevScrollHeightRef = useRef<number | null>(null);
  const prevTailSeqRef = useRef<number>(0);
  const initialScrolledRef = useRef(false);
  const liveInitialDoneRef = useRef(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [nearBottom, setNearBottom] = useState(true);
  const [showNewPill, setShowNewPill] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [touchToolbarId, setTouchToolbarId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const messageMap = useMemo(() => {
    const map = new Map<string, ChatMessage>();
    for (const key of Object.keys(replyTargets)) {
      map.set(key, replyTargets[key]);
    }
    for (const m of messages) {
      map.set(m.id, m);
    }
    return map;
  }, [messages, replyTargets]);

  const relevantEvents = useMemo(
    () =>
      jobEvents.filter((ev) =>
        [
          "Assigned",
          "In progress",
          "Completed",
          "Disputed",
          "Cancelled",
          "Expired",
        ].includes(ev.to_status)
      ),
    [jobEvents]
  );

  // Merge messages + job_events chronologically and insert Asia/Karachi date separators + 5-min grouping
  const timelineEntries: TimelineEntry[] = useMemo(() => {
    const rawItems: Array<
      | { type: "message"; atMs: number; seq: number; msg: ChatMessage }
      | { type: "event"; atMs: number; ev: ChatJobEvent }
    > = [];

    for (const m of messages) {
      rawItems.push({
        type: "message",
        atMs: new Date(m.created_at).getTime(),
        seq: m.seq,
        msg: m,
      });
    }
    for (const ev of relevantEvents) {
      rawItems.push({
        type: "event",
        atMs: new Date(ev.at).getTime(),
        ev,
      });
    }

    rawItems.sort((a, b) => {
      if (a.type === "message" && b.type === "message") {
        return a.seq - b.seq;
      }
      if (a.atMs !== b.atMs) return a.atMs - b.atMs;
      if (a.type === "event" && b.type === "message") return -1;
      if (a.type === "message" && b.type === "event") return 1;
      return 0;
    });

    const entries: TimelineEntry[] = [];
    let lastDayKey = "";
    let prevMsg: ChatMessage | null = null;

    for (const item of rawItems) {
      const iso = item.type === "message" ? item.msg.created_at : item.ev.at;
      const dayKey = getKarachiDayKey(iso);
      if (dayKey && dayKey !== lastDayKey) {
        entries.push({
          kind: "date",
          key: `date-${dayKey}`,
          label: formatChatDateSeparator(iso),
        });
        lastDayKey = dayKey;
        prevMsg = null;
      }

      if (item.type === "event") {
        entries.push({
          kind: "event",
          key: `ev-${item.ev.id}`,
          event: item.ev,
        });
        prevMsg = null;
      } else {
        const m = item.msg;
        const withinWindow =
          prevMsg !== null &&
          prevMsg.sender_id === m.sender_id &&
          new Date(m.created_at).getTime() -
            new Date(prevMsg.created_at).getTime() <=
            CHAT_GROUPING_WINDOW_MS;

        entries.push({
          kind: "message",
          key: m.client_id || m.id,
          message: m,
          showHeader: !withinWindow,
        });
        prevMsg = m;
      }
    }

    return entries;
  }, [messages, relevantEvents]);

  // Identify my latest seen message so "Seen" label appears once under the newest read message
  const myLastSeenMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (
        m.sender_id === userId &&
        m.delivery_status === "sent" &&
        otherLastReadSeq >= m.seq
      ) {
        return m.id;
      }
    }
    return null;
  }, [messages, userId, otherLastReadSeq]);

  const newestServerSeq = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].delivery_status === "sent") {
        return messages[i].seq;
      }
    }
    return 0;
  }, [messages]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  // Preserve scroll position when prepending older messages
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prevScrollHeightRef.current !== null) {
      const diff = el.scrollHeight - prevScrollHeightRef.current;
      el.scrollTop += diff;
      prevScrollHeightRef.current = null;
    }
  }, [messages.length]);

  // Initial scroll to bottom + auto-scroll on new messages
  useEffect(() => {
    if (loading) return;
    const el = scrollRef.current;
    if (!el) return;

    if (!initialScrolledRef.current && messages.length > 0) {
      scrollToBottom("auto");
      initialScrolledRef.current = true;
      liveInitialDoneRef.current = true;
      prevTailSeqRef.current = newestServerSeq;
      return;
    }

    const tail = messages[messages.length - 1];
    if (!tail) return;

    const isNewArrival =
      tail.delivery_status === "sending" ||
      (tail.delivery_status === "sent" && tail.seq > prevTailSeqRef.current);

    if (isNewArrival) {
      if (tail.sender_id === userId || nearBottom) {
        scrollToBottom("smooth");
        requestAnimationFrame(() => setShowNewPill(false));
      } else {
        requestAnimationFrame(() => setShowNewPill(true));
      }

      if (
        liveInitialDoneRef.current &&
        tail.delivery_status === "sent" &&
        tail.sender_id !== userId
      ) {
        const hasAudioOnly =
          !tail.body &&
          tail.attachments.some((att) => isChatAudioMime(att.mime));
        const text = `${otherUserName}: ${tail.deleted_at ? "Message deleted" : tail.body || (hasAudioOnly ? "Sent a voice message" : "Sent an image")}`;
        requestAnimationFrame(() => setLiveAnnouncement(text));
      }
    }

    if (newestServerSeq > prevTailSeqRef.current) {
      prevTailSeqRef.current = newestServerSeq;
    }
  }, [
    loading,
    messages,
    nearBottom,
    newestServerSeq,
    otherUserName,
    scrollToBottom,
    userId,
  ]);

  // Mark newest seq read when visible, focused, and near bottom
  useEffect(() => {
    if (loading || newestServerSeq <= 0) return;
    const triggerRead = () => {
      if (
        nearBottom &&
        document.visibilityState === "visible" &&
        document.hasFocus()
      ) {
        onVisibleLatestSeq(newestServerSeq);
      }
    };
    triggerRead();
    window.addEventListener("focus", triggerRead);
    document.addEventListener("visibilitychange", triggerRead);
    return () => {
      window.removeEventListener("focus", triggerRead);
      document.removeEventListener("visibilitychange", triggerRead);
    };
  }, [loading, nearBottom, newestServerSeq, onVisibleLatestSeq]);

  // Scroll & briefly highlight jump target (search result or reply click)
  useEffect(() => {
    if (!jumpTargetId) return;
    const el = messageRefs.current.get(jumpTargetId);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      const raf = requestAnimationFrame(() => {
        setHighlightedId(jumpTargetId);
        onJumpDone();
      });
      const t = setTimeout(() => setHighlightedId(null), 2000);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t);
      };
    }
  }, [jumpTargetId, messages, onJumpDone]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNear = distanceFromBottom <= 120;
    setNearBottom(isNear);
    if (isNear) {
      setShowNewPill(false);
    }

    if (el.scrollTop < 60 && hasOlder && !loadingOlder) {
      prevScrollHeightRef.current = el.scrollHeight;
      void onLoadOlder();
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-[var(--md-surface)]">
      {/* Polite live region announcing ONLY new incoming messages */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {isDisputed && (
        <div className="flex shrink-0 items-center gap-2 border-b border-[var(--md-outline-variant)] bg-[var(--warning-soft)] px-4 py-2 text-xs text-[var(--warning)]">
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            This job is under review. Messages cannot be edited or deleted.
          </span>
        </div>
      )}

      {isClosed && (
        <div className="flex shrink-0 items-center gap-2 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)] px-4 py-2 text-xs text-[var(--md-on-surface-variant)]">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {closedStatusLabel === "Completed"
              ? "This job is completed. You can view your chat history, but new messages cannot be sent."
              : `This conversation is closed because the job status is ${closedStatusLabel}.`}
          </span>
        </div>
      )}

      <div
        ref={scrollRef}
        role="log"
        aria-label="Conversation messages"
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5"
      >
        {hasOlder && (
          <div className="mb-3 text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => {
                if (scrollRef.current) {
                  prevScrollHeightRef.current = scrollRef.current.scrollHeight;
                }
                void onLoadOlder();
              }}
              className="chat-state-layer inline-flex h-8 items-center rounded-full border border-[var(--md-outline-variant)] px-3.5 text-xs font-medium text-[var(--md-primary)] disabled:opacity-50"
            >
              {loadingOlder ? "Loading older messages..." : "Load older messages"}
            </button>
          </div>
        )}

        {!loading && messages.length === 0 && relevantEvents.length === 0 ? (
          <div className="flex h-full min-h-[200px] items-center justify-center text-center">
            <p className="text-sm text-[var(--md-on-surface-variant)]">
              Say hello and agree the details.
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {timelineEntries.map((entry) => {
              if (entry.kind === "date") {
                return (
                  <div
                    key={entry.key}
                    className="my-4 flex items-center gap-3"
                    role="separator"
                    aria-label={entry.label}
                  >
                    <div className="h-px flex-1 bg-[var(--md-outline-variant)]" />
                    <span className="rounded-full bg-[var(--md-surface-container)] px-3 py-0.5 text-xs leading-4 font-medium text-[var(--md-on-surface-variant)]">
                      {entry.label}
                    </span>
                    <div className="h-px flex-1 bg-[var(--md-outline-variant)]" />
                  </div>
                );
              }

              if (entry.kind === "event") {
                return (
                  <div
                    key={entry.key}
                    className="my-3 text-center text-xs leading-4 text-[var(--md-on-surface-variant)]"
                  >
                    <span>{formatSystemEventLabel(entry.event)}</span>
                  </div>
                );
              }

              const msg = entry.message;
              const isOwn = msg.sender_id === userId;
              const senderDisplayName = isOwn ? userName : otherUserName;
              const replyOrigin = msg.reply_to_id
                ? messageMap.get(msg.reply_to_id) ?? null
                : null;
              const isHighlighted = highlightedId === msg.id;

              // Aggregate reactions by emoji
              const reactionGroups = new Map<
                string,
                { count: number; mine: boolean }
              >();
              for (const r of msg.reactions) {
                const cur = reactionGroups.get(r.emoji) ?? {
                  count: 0,
                  mine: false,
                };
                cur.count += 1;
                if (r.user_id === userId) cur.mine = true;
                reactionGroups.set(r.emoji, cur);
              }

              const isDeleted = Boolean(msg.deleted_at);
              const isSeen =
                isOwn &&
                msg.delivery_status === "sent" &&
                otherLastReadSeq >= msg.seq;
              const showSeenLabel = isSeen && msg.id === myLastSeenMessageId;

              return (
                <article
                  key={entry.key}
                  ref={(el) => {
                    if (el) {
                      messageRefs.current.set(msg.id, el);
                    } else {
                      messageRefs.current.delete(msg.id);
                    }
                  }}
                  tabIndex={0}
                  onTouchStart={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                    }
                    longPressTimerRef.current = setTimeout(() => {
                      setTouchToolbarId((cur) =>
                        cur === msg.id ? null : msg.id
                      );
                    }, 450);
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                    }
                  }}
                  className={cn(
                    "group/msg relative flex items-start gap-2.5 rounded-[12px] px-2 py-0.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]",
                    isOwn ? "flex-row-reverse justify-start" : "justify-start",
                    entry.showHeader && "mt-3 pt-1.5",
                    isHighlighted && "bg-[var(--md-primary-container)]/50"
                  )}
                >
                  {/* Left-side 32px avatar column for the other participant */}
                  {!isOwn && (
                    <div className="w-8 shrink-0 pt-0.5">
                      {entry.showHeader ? (
                        <Avatar
                          name={senderDisplayName}
                          className="h-8 w-8 text-xs"
                        />
                      ) : (
                        <span className="hidden text-[11px] leading-5 tabular-nums text-[var(--md-on-surface-variant)] group-hover/msg:inline">
                          {formatChatTime(msg.created_at)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Message column: right-aligned for own messages, left-aligned for the other person */}
                  <div
                    className={cn(
                      "flex min-w-0 max-w-[78%] sm:max-w-[70%] flex-col space-y-1",
                      isOwn ? "items-end" : "items-start"
                    )}
                  >
                    {entry.showHeader && (
                      <div
                        className={cn(
                          "flex flex-wrap items-baseline gap-2 px-1",
                          isOwn && "flex-row-reverse"
                        )}
                      >
                        <span className="text-sm font-medium leading-5 text-[var(--md-on-surface)]">
                          {senderDisplayName}
                        </span>
                        <span className="text-xs leading-4 tabular-nums text-[var(--md-on-surface-variant)]">
                          {formatChatTime(msg.created_at)}
                        </span>
                      </div>
                    )}

                    {/* Reply quote */}
                    {!isDeleted && msg.reply_to_id && (
                      <button
                        type="button"
                        onClick={() => {
                          void onJumpToMessage(
                            msg.reply_to_id!,
                            replyOrigin?.seq
                          );
                        }}
                        className="chat-state-layer flex max-w-full items-center gap-2 rounded-[8px] border-l-2 border-[var(--md-primary)] bg-[var(--md-surface-container-high)] px-2.5 py-1 text-left text-xs"
                      >
                        <span className="shrink-0 font-medium text-[var(--md-on-surface)]">
                          {replyOrigin
                            ? replyOrigin.sender_id === userId
                              ? "You"
                              : otherUserName
                            : "Original message"}
                        </span>
                        <span className="truncate text-[var(--md-on-surface-variant)]">
                          {replyOrigin
                            ? replyOrigin.deleted_at
                              ? "Message deleted"
                              : replyOrigin.body ||
                                (replyOrigin.attachments.some((a) =>
                                  isChatAudioMime(a.mime)
                                )
                                  ? "Voice message"
                                  : "Photo attachment")
                            : "Jump to message"}
                        </span>
                      </button>
                    )}

                    {/* Message bubble or deleted placeholder */}
                    {isDeleted ? (
                      <div className="rounded-[16px] bg-[var(--md-surface-container)] px-3.5 py-2">
                        <p className="text-sm leading-5 italic text-[var(--md-on-surface-variant)]">
                          Message deleted
                        </p>
                      </div>
                    ) : (
                      <>
                        {(msg.body || msg.edited_at) && (
                          <div
                            className={cn(
                              "rounded-[16px] px-3.5 py-2 text-sm leading-5 text-[var(--md-on-surface)] whitespace-pre-wrap break-words",
                              isOwn
                                ? "bg-[var(--md-primary-container)]"
                                : "bg-[var(--md-surface-container-high)]"
                            )}
                          >
                            {msg.body && renderMessageText(msg.body)}
                            {msg.edited_at && (
                              <span
                                className={cn(
                                  "text-xs leading-4 text-[var(--md-on-surface-variant)]",
                                  msg.body && "ml-1.5"
                                )}
                              >
                                (edited)
                              </span>
                            )}
                          </div>
                        )}

                        {/* Voice message attachments */}
                        {(() => {
                          const audioEntries = msg.attachments
                            .map((att, idx) => ({ att, idx }))
                            .filter(({ att }) => isChatAudioMime(att.mime));
                          if (audioEntries.length === 0) return null;
                          return (
                            <div className="mt-1 flex flex-col gap-1.5">
                              {audioEntries.map(({ att, idx }) => {
                                const pendingPreview =
                                  msg.local_pending_attachments?.[idx]
                                    ?.previewUrl;
                                const url =
                                  (att.path ? signedUrls[att.path] : null) ??
                                  pendingPreview ??
                                  null;
                                return (
                                  <VoiceMessagePlayer
                                    key={`${att.path || att.name}-${idx}`}
                                    src={url}
                                    durationSeconds={att.duration_seconds}
                                    isOwn={isOwn}
                                  />
                                );
                              })}
                            </div>
                          );
                        })()}

                        {/* Image attachments (1 to 3) */}
                        {(() => {
                          const imageEntries = msg.attachments
                            .map((att, idx) => ({ att, idx }))
                            .filter(({ att }) => !isChatAudioMime(att.mime));
                          if (imageEntries.length === 0) return null;

                          const galleryItems = imageEntries
                            .map(({ att, idx }) => ({
                              attachment: att,
                              url:
                                (att.path ? signedUrls[att.path] : null) ??
                                msg.local_pending_attachments?.[idx]
                                  ?.previewUrl ??
                                "",
                            }))
                            .filter((item) => Boolean(item.url));

                          return (
                            <div
                              className={cn(
                                "mt-1 grid max-w-md gap-2",
                                imageEntries.length === 1
                                  ? "grid-cols-1 max-w-xs"
                                  : imageEntries.length === 2
                                    ? "grid-cols-2"
                                    : "grid-cols-3"
                              )}
                            >
                              {imageEntries.map(({ att, idx }) => {
                                const pendingPreview =
                                  msg.local_pending_attachments?.[idx]
                                    ?.previewUrl;
                                const url =
                                  (att.path ? signedUrls[att.path] : null) ??
                                  pendingPreview ??
                                  null;
                                const ratio =
                                  (att.width ?? 0) > 0 && (att.height ?? 0) > 0
                                    ? `${att.width} / ${att.height}`
                                    : "4 / 3";
                                const galleryIdx = galleryItems.findIndex(
                                  (item) =>
                                    item.attachment.path === att.path &&
                                    item.attachment.name === att.name
                                );

                                return (
                                  <div
                                    key={`${att.path || att.name}-${idx}`}
                                    style={{ aspectRatio: ratio }}
                                    className="overflow-hidden rounded-[12px] border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)]"
                                  >
                                    {url ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenLightbox(
                                            galleryItems,
                                            Math.max(0, galleryIdx)
                                          )
                                        }
                                        aria-label={`Open image ${att.name}`}
                                        className="h-full w-full block focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]"
                                      >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                          src={url}
                                          alt={att.name}
                                          className="h-full w-full object-cover"
                                        />
                                      </button>
                                    ) : (
                                      <div className="flex h-full w-full items-center justify-center p-2 text-xs text-[var(--md-on-surface-variant)]">
                                        Loading photo...
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </>
                    )}

                    {/* Reaction chips */}
                    {!isDeleted && reactionGroups.size > 0 && (
                      <div
                        className={cn(
                          "mt-0.5 flex flex-wrap items-center gap-1.5",
                          isOwn && "justify-end"
                        )}
                      >
                        {Array.from(reactionGroups.entries()).map(
                          ([emoji, info]) => (
                            <button
                              key={emoji}
                              type="button"
                              aria-pressed={info.mine}
                              aria-label={`${emoji} reaction, ${info.count}`}
                              onClick={() => onReact(msg.id, emoji)}
                              className={cn(
                                "chat-state-layer inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs leading-4 font-medium tabular-nums",
                                info.mine
                                  ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] ring-1 ring-[var(--md-primary)]/25"
                                  : "bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]"
                              )}
                            >
                              <span>{emoji}</span>
                              <span>{info.count}</span>
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          aria-label="Add another reaction"
                          onClick={() => {
                            const nextEmoji = REACTION_EMOJIS[0].emoji;
                            onReact(msg.id, nextEmoji);
                          }}
                          className="chat-state-layer inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)]"
                        >
                          <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {/* Delivery status on my messages: 1 tick (not active), 2 ticks (active), 2 green ticks + Seen (seen) */}
                    {isOwn && (
                      <div className="flex flex-wrap items-center justify-end gap-1.5 px-1 text-xs leading-4 text-[var(--md-on-surface-variant)]">
                        {!entry.showHeader && (
                          <span className="hidden text-[11px] tabular-nums group-hover/msg:inline">
                            {formatChatTime(msg.created_at)}
                          </span>
                        )}

                        {msg.delivery_status === "sending" && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            <span>Sending</span>
                          </span>
                        )}

                        {msg.delivery_status === "failed" && (
                          <span className="inline-flex flex-wrap items-center gap-2 text-[var(--md-error)]">
                            <span className="inline-flex items-center gap-1">
                              <AlertCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>
                                Failed
                                {msg.error_message
                                  ? ` · ${msg.error_message}`
                                  : ""}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => onRetryFailed(msg.client_id)}
                              className="inline-flex items-center gap-1 font-medium underline"
                            >
                              <RotateCcw
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              <span>Retry</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDiscardFailed(msg.client_id)}
                              className="inline-flex items-center gap-1 font-medium underline"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              <span>Discard</span>
                            </button>
                          </span>
                        )}

                        {msg.delivery_status === "sent" && isSeen && (
                          <span
                            aria-label="Seen"
                            className="inline-flex items-center gap-1 text-[var(--md-primary)]"
                          >
                            <CheckCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            {showSeenLabel && (
                              <span className="font-medium">Seen</span>
                            )}
                          </span>
                        )}

                        {msg.delivery_status === "sent" &&
                          !isSeen &&
                          otherOnline && (
                            <span
                              aria-label="Delivered"
                              className="inline-flex items-center"
                            >
                              <CheckCheck
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </span>
                          )}

                        {msg.delivery_status === "sent" &&
                          !isSeen &&
                          !otherOnline && (
                            <span
                              aria-label="Sent"
                              className="inline-flex items-center"
                            >
                              <Check
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                      </div>
                    )}
                  </div>

                  {/* Hover / focus / touch toolbar */}
                  <div className="shrink-0 self-start">
                    <MessageToolbar
                      message={msg}
                      isOwn={isOwn}
                      isDisputed={isDisputed}
                      isClosed={isClosed}
                      touchOpen={touchToolbarId === msg.id}
                      onCloseTouch={() => setTouchToolbarId(null)}
                      onReact={onReact}
                      onReply={onReply}
                      onEdit={onEdit}
                      onRequestDelete={(target) => setDeleteTarget(target)}
                      onReportMessage={onReportMessage}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Typing indicator row */}
        {otherTyping && (
          <div className="mt-2 flex items-center gap-2 px-2 py-1 text-xs text-[var(--md-on-surface-variant)]">
            <Avatar name={otherUserName} className="h-6 w-6 text-[10px]" />
            <span>{otherUserName} is typing...</span>
          </div>
        )}
      </div>

      {/* Scroll-to-latest pill when scrolled up */}
      {showNewPill && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
          <button
            type="button"
            onClick={() => {
              scrollToBottom("smooth");
              setShowNewPill(false);
            }}
            className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--md-primary)] px-3.5 text-xs font-medium text-[var(--md-on-primary)] shadow-[var(--shadow-popover)]"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New messages</span>
          </button>
        </div>
      )}

      {/* Delete confirmation dialog */}
      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete message"
        description="This message will be replaced with 'Message deleted' for both participants."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? "Deleting..." : "Delete"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--md-on-surface-variant)]">
          Are you sure you want to delete this message?
        </p>
      </Dialog>
    </div>
  );
}
