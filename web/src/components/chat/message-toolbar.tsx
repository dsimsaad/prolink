"use client";

import { memo, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Copy,
  Edit3,
  Flag,
  MoreVertical,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { ActionMenu, type MenuItem } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { CHAT_EDIT_WINDOW_MS } from "@/lib/chat/config";
import { REACTION_EMOJIS } from "@/lib/chat/emoji";
import type { ChatMessage } from "@/lib/chat/types";

// Single shared 30s clock for editable message toolbars (avoids 1 setInterval per message row)
const clockSubscribers = new Set<() => void>();
let sharedClockTimer: number | null = null;
let sharedClockNow = Date.now();

function subscribeSharedEditClock(listener: () => void): () => void {
  clockSubscribers.add(listener);
  if (sharedClockTimer === null && typeof window !== "undefined") {
    sharedClockNow = Date.now();
    sharedClockTimer = window.setInterval(() => {
      sharedClockNow = Date.now();
      for (const cb of clockSubscribers) {
        cb();
      }
    }, 30_000);
  }
  return () => {
    clockSubscribers.delete(listener);
    if (clockSubscribers.size === 0 && sharedClockTimer !== null) {
      window.clearInterval(sharedClockTimer);
      sharedClockTimer = null;
    }
  };
}

function subscribeNoop(): () => void {
  return () => {};
}

function getSharedClockSnapshot(): number {
  return sharedClockNow;
}

function getServerClockSnapshot(): number {
  return 0;
}

interface MessageToolbarProps {
  message: ChatMessage;
  isOwn: boolean;
  isDisputed: boolean;
  isClosed: boolean;
  touchOpen: boolean;
  onCloseTouch: () => void;
  onReact: (messageId: string, emoji: string) => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onRequestDelete: (message: ChatMessage) => void;
  onReportMessage: (message: ChatMessage) => void;
}

export const MessageToolbar = memo(function MessageToolbar({
  message,
  isOwn,
  isDisputed,
  isClosed,
  touchOpen,
  onCloseTouch,
  onReact,
  onReply,
  onEdit,
  onRequestDelete,
  onReportMessage,
}: MessageToolbarProps) {
  const { toast } = useToast();
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  const createdMs = new Date(message.created_at).getTime();
  const canTrackEditWindow =
    isOwn &&
    !isDisputed &&
    !message.deleted_at &&
    message.delivery_status === "sent";

  const nowMs = useSyncExternalStore(
    canTrackEditWindow ? subscribeSharedEditClock : subscribeNoop,
    getSharedClockSnapshot,
    getServerClockSnapshot
  );

  useEffect(() => {
    if (!reactionPickerOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setReactionPickerOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setReactionPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [reactionPickerOpen]);

  if (message.deleted_at || message.delivery_status !== "sent") {
    return null;
  }

  const withinEditWindow =
    nowMs > 0 ? nowMs - createdMs <= CHAT_EDIT_WINDOW_MS : false;
  const canEdit = isOwn && !isDisputed && withinEditWindow;
  const canDelete = isOwn && !isDisputed;

  const menuItems: MenuItem[] = [];
  if (message.body.trim().length > 0) {
    menuItems.push({
      key: "copy",
      label: "Copy text",
      icon: <Copy className="h-4 w-4" aria-hidden="true" />,
      onClick: () => {
        void navigator.clipboard?.writeText(message.body).then(() => {
          toast({ title: "Copied to clipboard", tone: "info" });
        });
        onCloseTouch();
      },
    });
  }
  if (canEdit) {
    menuItems.push({
      key: "edit",
      label: "Edit",
      icon: <Edit3 className="h-4 w-4" aria-hidden="true" />,
      onClick: () => {
        onEdit(message);
        onCloseTouch();
      },
    });
  }
  if (canDelete) {
    menuItems.push({
      key: "delete",
      label: "Delete",
      icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
      tone: "destructive",
      onClick: () => {
        onRequestDelete(message);
        onCloseTouch();
      },
    });
  }
  menuItems.push({
    key: "report",
    label: "Report message",
    icon: <Flag className="h-4 w-4" aria-hidden="true" />,
    tone: "destructive",
    dividerBefore: menuItems.length > 0,
    onClick: () => {
      onReportMessage(message);
      onCloseTouch();
    },
  });

  return (
    <div
      ref={pickerRef}
      className={cn(
        "relative flex items-center gap-0.5 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-1 py-0.5 shadow-[var(--shadow-popover)] transition-opacity duration-150",
        touchOpen || reactionPickerOpen
          ? "opacity-100 pointer-events-auto"
          : "opacity-0 pointer-events-none group-hover/msg:opacity-100 group-hover/msg:pointer-events-auto group-focus-within/msg:opacity-100 group-focus-within/msg:pointer-events-auto"
      )}
    >
      {!isClosed && (
        <button
          type="button"
          aria-label="Add reaction"
          aria-expanded={reactionPickerOpen}
          onClick={() => setReactionPickerOpen((prev) => !prev)}
          className="chat-state-layer inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
        >
          <SmilePlus className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      {!isClosed && (
        <button
          type="button"
          aria-label="Reply to message"
          onClick={() => {
            onReply(message);
            onCloseTouch();
          }}
          className="chat-state-layer inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
        >
          <Reply className="h-4 w-4" aria-hidden="true" />
        </button>
      )}

      <ActionMenu
        ariaLabel="Message options"
        items={menuItems}
        widthClass="w-44"
        trigger={(props) => (
          <button
            type="button"
            {...props}
            aria-label="More message options"
            className="chat-state-layer inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
          >
            <MoreVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      />

      {!isClosed && reactionPickerOpen && (
        <div
          role="dialog"
          aria-label="Choose a reaction"
          className="dash-popover-in absolute bottom-full right-0 z-50 mb-1.5 flex items-center gap-1 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-2 py-1 shadow-[var(--shadow-popover)]"
        >
          {REACTION_EMOJIS.map((item) => (
            <button
              key={item.emoji}
              type="button"
              aria-label={`React with ${item.label}`}
              onClick={() => {
                onReact(message.id, item.emoji);
                setReactionPickerOpen(false);
                onCloseTouch();
              }}
              className="chat-state-layer inline-flex h-8 w-8 items-center justify-center rounded-full text-base"
            >
              {item.emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
