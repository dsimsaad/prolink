"use client";

import {
  memo,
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
  Reply,
  RotateCcw,
  ShieldAlert,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { DeleteMessageDialog } from "@/components/chat/delete-message-dialog";
import { isChatAudioMime } from "@/lib/chat/attachments";
import { CHAT_GROUPING_WINDOW_MS } from "@/lib/chat/config";
import { REACTION_EMOJIS } from "@/lib/chat/emoji";

const EMPTY_SIGNED_URLS: Record<string, string> = {};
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

interface MessageRowProps {
  message: ChatMessage;
  showHeader: boolean;
  replyOrigin: ChatMessage | null;
  signedUrls: Record<string, string>;
  userId: string;
  userName: string;
  otherUserName: string;
  isSeen: boolean;
  showSeenLabel: boolean;
  isDelivered: boolean;
  isHighlighted: boolean;
  touchOpen: boolean;
  isDisputed: boolean;
  isClosed: boolean;
  registerMessageRef: (id: string, el: HTMLElement | null) => void;
  onTouchStartMsg: (id: string) => void;
  onTouchEndMsg: () => void;
  onCloseTouch: () => void;
  onJumpToMessage: (messageId: string, seq?: number) => Promise<void>;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onRequestDelete: (message: ChatMessage) => void;
  onRetryFailed: (clientId: string) => void;
  onDiscardFailed: (clientId: string) => void;
  onReportMessage: (message: ChatMessage) => void;
  onOpenLightbox: (
    items: { attachment: ChatAttachment; url: string }[],
    index: number
  ) => void;
}

const SWIPE_LOCK_PX = 8;
const SWIPE_TRIGGER_PX = 54;
const SWIPE_MAX_PX = 76;

const MessageRow = memo(function MessageRow({
  message: msg,
  showHeader,
  replyOrigin,
  signedUrls,
  userId,
  userName,
  otherUserName,
  isSeen,
  showSeenLabel,
  isDelivered,
  isHighlighted,
  touchOpen,
  isDisputed,
  isClosed,
  registerMessageRef,
  onTouchStartMsg,
  onTouchEndMsg,
  onCloseTouch,
  onJumpToMessage,
  onReact,
  onReply,
  onEdit,
  onRequestDelete,
  onRetryFailed,
  onDiscardFailed,
  onReportMessage,
  onOpenLightbox,
}: MessageRowProps) {
  const isOwn = msg.sender_id === userId;
  const senderDisplayName = isOwn ? userName : otherUserName;
  const isDeleted = Boolean(msg.deleted_at);
  const canSwipeReply =
    !isClosed && !isDeleted && msg.delivery_status === "sent";

  const swipeRowRef = useRef<HTMLDivElement>(null);
  const swipeBadgeRef = useRef<HTMLDivElement>(null);
  const swipeStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    dir: 1 | -1;
    lock: "pending" | "horizontal" | "vertical";
    triggered: boolean;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    dir: 1,
    lock: "pending",
    triggered: false,
  });

  function handleRowTouchStart(e: React.TouchEvent<HTMLElement>) {
    onTouchStartMsg(msg.id);

    if (
      !canSwipeReply ||
      typeof window === "undefined" ||
      window.innerWidth >= 640 ||
      e.touches.length !== 1
    ) {
      swipeStateRef.current.active = false;
      return;
    }

    const target = e.target;
    if (
      target instanceof Element &&
      target.closest('input[type="range"], [role="slider"]')
    ) {
      swipeStateRef.current.active = false;
      return;
    }

    const touch = e.touches[0];
    const dir: 1 | -1 = document.documentElement.dir === "rtl" ? -1 : 1;
    swipeStateRef.current = {
      active: true,
      startX: touch.clientX,
      startY: touch.clientY,
      dir,
      lock: "pending",
      triggered: false,
    };

    if (swipeRowRef.current) {
      swipeRowRef.current.style.transition = "none";
    }
    if (swipeBadgeRef.current) {
      swipeBadgeRef.current.style.transition = "background-color 150ms ease, color 150ms ease";
    }
  }

  function handleRowTouchMove(e: React.TouchEvent<HTMLElement>) {
    const state = swipeStateRef.current;
    if (!state.active || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - state.startX;
    const dy = touch.clientY - state.startY;

    if (Math.abs(dx) > SWIPE_LOCK_PX || Math.abs(dy) > SWIPE_LOCK_PX) {
      onTouchEndMsg();
    }

    if (state.lock === "pending") {
      if (Math.abs(dx) < SWIPE_LOCK_PX && Math.abs(dy) < SWIPE_LOCK_PX) {
        return;
      }
      if (Math.abs(dy) >= Math.abs(dx)) {
        state.lock = "vertical";
        return;
      }
      state.lock = "horizontal";
    }

    if (state.lock !== "horizontal") return;

    const rawForward = dx * state.dir;
    if (rawForward <= 0) {
      state.triggered = false;
      if (swipeRowRef.current) {
        swipeRowRef.current.style.transform = "translate3d(0, 0, 0)";
      }
      if (swipeBadgeRef.current) {
        swipeBadgeRef.current.style.opacity = "0";
        swipeBadgeRef.current.style.transform = "translateY(-50%) scale(0.55)";
        swipeBadgeRef.current.dataset.ready = "false";
      }
      return;
    }

    const offset =
      rawForward <= SWIPE_TRIGGER_PX
        ? rawForward
        : Math.min(
            SWIPE_MAX_PX,
            SWIPE_TRIGGER_PX + (rawForward - SWIPE_TRIGGER_PX) * 0.28
          );
    const reached = offset >= SWIPE_TRIGGER_PX;

    if (reached && !state.triggered) {
      state.triggered = true;
      try {
        navigator.vibrate?.(12);
      } catch {
        // Ignore if vibration is unsupported or blocked
      }
    } else if (!reached && state.triggered) {
      state.triggered = false;
    }

    if (swipeRowRef.current) {
      swipeRowRef.current.style.transform = `translate3d(${offset * state.dir}px, 0, 0)`;
    }
    if (swipeBadgeRef.current) {
      const progress = Math.min(1, offset / SWIPE_TRIGGER_PX);
      const scale = state.triggered ? 1.14 : 0.55 + progress * 0.45;
      swipeBadgeRef.current.style.opacity = String(progress);
      swipeBadgeRef.current.style.transform = `translateY(-50%) scale(${scale})`;
      swipeBadgeRef.current.dataset.ready = state.triggered ? "true" : "false";
    }
  }

  function finishRowSwipe(shouldTriggerReply: boolean) {
    onTouchEndMsg();
    const state = swipeStateRef.current;
    if (!state.active) return;

    const didTrigger = shouldTriggerReply && state.lock === "horizontal" && state.triggered;
    state.active = false;
    state.lock = "pending";
    state.triggered = false;

    if (swipeRowRef.current) {
      swipeRowRef.current.style.transition =
        "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
      swipeRowRef.current.style.transform = "translate3d(0, 0, 0)";
    }
    if (swipeBadgeRef.current) {
      swipeBadgeRef.current.style.transition =
        "opacity 200ms ease, transform 200ms ease, background-color 150ms ease, color 150ms ease";
      swipeBadgeRef.current.style.opacity = "0";
      swipeBadgeRef.current.style.transform = "translateY(-50%) scale(0.55)";
      swipeBadgeRef.current.dataset.ready = "false";
    }

    if (didTrigger) {
      onCloseTouch();
      onReply(msg);
    }
  }

  const reactionGroups = useMemo(() => {
    const groups = new Map<string, { count: number; mine: boolean }>();
    for (const r of msg.reactions) {
      const cur = groups.get(r.emoji) ?? { count: 0, mine: false };
      cur.count += 1;
      if (r.user_id === userId) cur.mine = true;
      groups.set(r.emoji, cur);
    }
    return groups;
  }, [msg.reactions, userId]);

  const { audioEntries, imageEntries, galleryItems } = useMemo(() => {
    const audios: Array<{ att: ChatAttachment; idx: number }> = [];
    const images: Array<{ att: ChatAttachment; idx: number }> = [];
    for (let idx = 0; idx < msg.attachments.length; idx += 1) {
      const att = msg.attachments[idx];
      if (isChatAudioMime(att.mime)) {
        audios.push({ att, idx });
      } else {
        images.push({ att, idx });
      }
    }
    const gallery = images
      .map(({ att, idx }) => ({
        attachment: att,
        url:
          (att.path ? signedUrls[att.path] : null) ??
          msg.local_pending_attachments?.[idx]?.previewUrl ??
          "",
      }))
      .filter((item) => Boolean(item.url));
    return { audioEntries: audios, imageEntries: images, galleryItems: gallery };
  }, [msg.attachments, msg.local_pending_attachments, signedUrls]);

  const setArticleRef = useCallback(
    (el: HTMLElement | null) => {
      registerMessageRef(msg.id, el);
    },
    [msg.id, registerMessageRef]
  );

  return (
    <article
      ref={setArticleRef}
      tabIndex={0}
      onTouchStart={handleRowTouchStart}
      onTouchMove={handleRowTouchMove}
      onTouchEnd={() => finishRowSwipe(true)}
      onTouchCancel={() => finishRowSwipe(false)}
      className={cn(
        "group/msg relative rounded-[12px] px-2 py-0.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--md-primary)] touch-pan-y sm:touch-auto",
        showHeader && "mt-3 pt-1.5",
        isHighlighted && "bg-[var(--md-primary-container)]/50"
      )}
    >
      {/* Mobile-only WhatsApp-style swipe-to-reply indicator */}
      {canSwipeReply && (
        <div
          ref={swipeBadgeRef}
          aria-hidden="true"
          data-ready="false"
          style={{ opacity: 0, transform: "translateY(-50%) scale(0.55)" }}
          className="pointer-events-none absolute start-2 top-1/2 z-0 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--md-surface-container-high)] text-[var(--md-primary)] shadow-xs data-[ready=true]:bg-[var(--md-primary)] data-[ready=true]:text-[var(--md-on-primary)] sm:hidden"
        >
          <Reply className="h-4 w-4" />
        </div>
      )}

      <div
        ref={swipeRowRef}
        className={cn(
          "relative z-10 flex items-start gap-2.5 will-change-transform sm:static sm:z-auto sm:will-change-auto",
          isOwn ? "flex-row-reverse justify-start" : "justify-start"
        )}
      >
      {!isOwn && (
        <div className="w-8 shrink-0 pt-0.5">
          {showHeader ? (
            <Avatar name={senderDisplayName} className="h-8 w-8 text-xs" />
          ) : (
            <span className="hidden text-[11px] leading-5 tabular-nums text-[var(--md-on-surface-variant)] group-hover/msg:inline">
              {formatChatTime(msg.created_at)}
            </span>
          )}
        </div>
      )}

      <div
        className={cn(
          "flex min-w-0 max-w-[78%] sm:max-w-[70%] flex-col space-y-1",
          isOwn ? "items-end" : "items-start"
        )}
      >
        {showHeader && (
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

        {!isDeleted && msg.reply_to_id && (
          <button
            type="button"
            onClick={() => {
              void onJumpToMessage(msg.reply_to_id!, replyOrigin?.seq);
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
                    (replyOrigin.attachments.some((a) => isChatAudioMime(a.mime))
                      ? "Voice message"
                      : "Photo attachment")
                : "Jump to message"}
            </span>
          </button>
        )}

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

            {audioEntries.length > 0 && (
              <div className="mt-1 flex flex-col gap-1.5">
                {audioEntries.map(({ att, idx }) => {
                  const pendingPreview =
                    msg.local_pending_attachments?.[idx]?.previewUrl;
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
            )}

            {imageEntries.length > 0 && (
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
                    msg.local_pending_attachments?.[idx]?.previewUrl;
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
                            onOpenLightbox(galleryItems, Math.max(0, galleryIdx))
                          }
                          aria-label={`Open image ${att.name}`}
                          className="h-full w-full block focus-visible:outline-2 focus-visible:outline-[var(--md-primary)]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt={att.name}
                            loading="lazy"
                            decoding="async"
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
            )}
          </>
        )}

        {!isDeleted && reactionGroups.size > 0 && (
          <div
            className={cn(
              "mt-0.5 flex flex-wrap items-center gap-1.5",
              isOwn && "justify-end"
            )}
          >
            {Array.from(reactionGroups.entries()).map(([emoji, info]) => (
              <button
                key={emoji}
                type="button"
                disabled={isClosed}
                aria-pressed={info.mine}
                aria-label={`${emoji} reaction, ${info.count}`}
                onClick={() => {
                  if (!isClosed) onReact(msg.id, emoji);
                }}
                className={cn(
                  "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs leading-4 font-medium tabular-nums",
                  !isClosed && "chat-state-layer",
                  isClosed && "cursor-default opacity-80",
                  info.mine
                    ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] ring-1 ring-[var(--md-primary)]/25"
                    : "bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)]"
                )}
              >
                <span>{emoji}</span>
                <span>{info.count}</span>
              </button>
            ))}
            {!isClosed && (
              <button
                type="button"
                aria-label="Add another reaction"
                onClick={() => onReact(msg.id, REACTION_EMOJIS[0].emoji)}
                className="chat-state-layer inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--md-outline-variant)] text-[var(--md-on-surface-variant)]"
              >
                <SmilePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {isOwn && (
          <div className="flex flex-wrap items-center justify-end gap-1.5 px-1 text-xs leading-4 text-[var(--md-on-surface-variant)]">
            {!showHeader && (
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
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Failed
                    {msg.error_message ? ` · ${msg.error_message}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onRetryFailed(msg.client_id)}
                  className="inline-flex items-center gap-1 font-medium underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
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
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {showSeenLabel && <span className="font-medium">Seen</span>}
              </span>
            )}

            {isDelivered && (
              <span aria-label="Delivered" className="inline-flex items-center">
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}

            {msg.delivery_status === "sent" && !isSeen && !isDelivered && (
              <span aria-label="Sent" className="inline-flex items-center">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 self-start">
        <MessageToolbar
          message={msg}
          isOwn={isOwn}
          isDisputed={isDisputed}
          isClosed={isClosed}
          touchOpen={touchOpen}
          onCloseTouch={onCloseTouch}
          onReact={onReact}
          onReply={onReply}
          onEdit={onEdit}
          onRequestDelete={onRequestDelete}
          onReportMessage={onReportMessage}
        />
      </div>
      </div>
    </article>
  );
});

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

  // Position at bottom before first paint to prevent a top-to-bottom jump
  useLayoutEffect(() => {
    if (loading || initialScrolledRef.current || messages.length === 0) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    initialScrolledRef.current = true;
    liveInitialDoneRef.current = true;
    prevTailSeqRef.current = newestServerSeq;
  }, [loading, messages.length, newestServerSeq]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (loading || !initialScrolledRef.current) return;
    const el = scrollRef.current;
    if (!el) return;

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

  // Mark newest seq read when visible and near bottom
  useEffect(() => {
    if (loading || newestServerSeq <= 0) return;
    const triggerRead = () => {
      if (nearBottom && document.visibilityState === "visible") {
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

  const scrollRafRef = useRef<number | null>(null);

  const registerMessageRef = useCallback(
    (id: string, el: HTMLElement | null) => {
      if (el) {
        messageRefs.current.set(id, el);
      } else {
        messageRefs.current.delete(id);
      }
    },
    []
  );

  const handleTouchStartMsg = useCallback((id: string) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = setTimeout(() => {
      setTouchToolbarId((cur) => (cur === id ? null : id));
    }, 450);
  }, []);

  const handleTouchEndMsg = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
    }
  }, []);

  const handleCloseTouch = useCallback(() => {
    setTouchToolbarId(null);
  }, []);

  const handleRequestDelete = useCallback((target: ChatMessage) => {
    setDeleteTarget(target);
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  function handleScroll() {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = scrollRef.current;
      if (!el) return;
      const distanceFromBottom =
        el.scrollHeight - el.scrollTop - el.clientHeight;
      const isNear = distanceFromBottom <= 120;
      setNearBottom(isNear);
      if (isNear) {
        setShowNewPill(false);
      }

      if (el.scrollTop < 60 && hasOlder && !loadingOlder) {
        prevScrollHeightRef.current = el.scrollHeight;
        void onLoadOlder();
      }
    });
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
            This job is disputed and under review. Chat is locked — messages
            cannot be sent, edited, or deleted.
          </span>
        </div>
      )}

      {isClosed && !isDisputed && (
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
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pt-4 pb-0 sm:px-5"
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
          <div className="flex min-h-full flex-col justify-end space-y-0.5 pb-1">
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
              const replyOrigin = msg.reply_to_id
                ? messageMap.get(msg.reply_to_id) ?? null
                : null;
              const isSeen =
                isOwn &&
                msg.delivery_status === "sent" &&
                otherLastReadSeq >= msg.seq;
              const isDelivered =
                isOwn &&
                msg.delivery_status === "sent" &&
                !isSeen &&
                otherOnline;

              return (
                <MessageRow
                  key={entry.key}
                  message={msg}
                  showHeader={entry.showHeader}
                  replyOrigin={replyOrigin}
                  signedUrls={msg.attachments.length > 0 ? signedUrls : EMPTY_SIGNED_URLS}
                  userId={userId}
                  userName={userName}
                  otherUserName={otherUserName}
                  isSeen={isSeen}
                  showSeenLabel={isSeen && msg.id === myLastSeenMessageId}
                  isDelivered={isDelivered}
                  isHighlighted={highlightedId === msg.id}
                  touchOpen={touchToolbarId === msg.id}
                  isDisputed={isDisputed}
                  isClosed={isClosed}
                  registerMessageRef={registerMessageRef}
                  onTouchStartMsg={handleTouchStartMsg}
                  onTouchEndMsg={handleTouchEndMsg}
                  onCloseTouch={handleCloseTouch}
                  onJumpToMessage={onJumpToMessage}
                  onReact={onReact}
                  onReply={onReply}
                  onEdit={onEdit}
                  onRequestDelete={handleRequestDelete}
                  onRetryFailed={onRetryFailed}
                  onDiscardFailed={onDiscardFailed}
                  onReportMessage={onReportMessage}
                  onOpenLightbox={onOpenLightbox}
                />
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
      <DeleteMessageDialog
        open={deleteTarget !== null}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
