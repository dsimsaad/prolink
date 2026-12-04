"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus, SendHorizontal, Smile, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { IconButton } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  CHAT_COUNTER_VISIBLE_AFTER,
  CHAT_MAX_ATTACHMENTS,
  CHAT_MAX_BODY_LENGTH,
} from "@/lib/chat/config";
import {
  formatBytesCompact,
  prepareImageAttachment,
} from "@/lib/chat/attachments";
import { COMPOSER_EMOJI_GROUPS } from "@/lib/chat/emoji";
import type { ChatMessage, ChatPendingAttachment } from "@/lib/chat/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface MessageComposerProps {
  userId: string;
  disabled: boolean;
  disabledReason?: string;
  otherUserName: string;
  replyTo: ChatMessage | null;
  editingMessage: ChatMessage | null;
  autoFocusTrigger?: string | number;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onRequestEditLast: () => void;
  onTyping: (isTyping: boolean) => void;
  onSend: (
    body: string,
    replyToId: string | null,
    attachments: ChatPendingAttachment[]
  ) => Promise<void> | void;
  onSaveEdit: (messageId: string, body: string) => Promise<void>;
}

export function MessageComposer({
  userId,
  disabled,
  disabledReason,
  otherUserName,
  replyTo,
  editingMessage,
  autoFocusTrigger,
  onCancelReply,
  onCancelEdit,
  onRequestEditLast,
  onTyping,
  onSend,
  onSaveEdit,
}: MessageComposerProps) {
  const { toast } = useToast();
  const { t, pick } = useLanguage();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);

  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<ChatPendingAttachment[]>([]);
  const [processingImages, setProcessingImages] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [prevEditingId, setPrevEditingId] = useState<string | null>(null);

  const currentEditingId = editingMessage?.id ?? null;
  if (currentEditingId !== prevEditingId) {
    setPrevEditingId(currentEditingId);
    if (editingMessage) {
      setBody(editingMessage.body);
      setEmojiOpen(false);
    }
  }

  // Focus composer when thread changes or empty state focuses
  useEffect(() => {
    if (!disabled) {
      textareaRef.current?.focus();
    }
  }, [autoFocusTrigger, disabled]);

  // Focus and place caret at end when entering edit mode
  useEffect(() => {
    if (editingMessage) {
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyTo) {
      textareaRef.current?.focus();
    }
  }, [replyTo]);

  // Auto-grow textarea up to 6 lines (~144px) before paint to avoid initial size jump
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (body.length === 0) {
      el.style.height = "36px";
      el.style.overflowY = "hidden";
      return;
    }
    el.style.height = "auto";
    const maxHeight = 144;
    const nextHeight = Math.max(36, Math.min(el.scrollHeight, maxHeight));
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [body]);

  // Close emoji popover on outside click / Escape
  useEffect(() => {
    if (!emojiOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (
        emojiPanelRef.current &&
        !emojiPanelRef.current.contains(e.target as Node)
      ) {
        setEmojiOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEmojiOpen(false);
        textareaRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [emojiOpen]);

  async function handleFiles(fileList: FileList | File[]) {
    if (disabled || editingMessage) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const remainingSlots = CHAT_MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      toast({
        title: `Maximum ${CHAT_MAX_ATTACHMENTS} images per message`,
        tone: "info",
      });
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    setProcessingImages(true);
    try {
      const prepared: ChatPendingAttachment[] = [];
      for (const file of toProcess) {
        try {
          prepared.push(await prepareImageAttachment(file));
        } catch (err) {
          toast({
            title: "Image skipped",
            description:
              err instanceof Error ? err.message : "Could not process image.",
            tone: "error",
          });
        }
      }
      if (prepared.length > 0) {
        setAttachments((prev) => [...prev, ...prepared].slice(0, CHAT_MAX_ATTACHMENTS));
      }
    } finally {
      setProcessingImages(false);
    }
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((a) => a.id !== id);
    });
  }

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => (prev + emoji).slice(0, CHAT_MAX_BODY_LENGTH));
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = (body.slice(0, start) + emoji + body.slice(end)).slice(
      0,
      CHAT_MAX_BODY_LENGTH
    );
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = Math.min(start + emoji.length, next.length);
      el.setSelectionRange(pos, pos);
    });
  }

  async function handleSubmit() {
    if (disabled || savingEdit || processingImages) return;
    const trimmed = body.trim();

    if (editingMessage) {
      if (
        !trimmed &&
        editingMessage.attachments.length === 0
      ) {
        return;
      }
      setSavingEdit(true);
      try {
        await onSaveEdit(editingMessage.id, trimmed);
        setBody("");
        onCancelEdit();
      } catch (err) {
        toast({
          title: "Could not edit message",
          description: err instanceof Error ? err.message : "Try again.",
          tone: "error",
        });
      } finally {
        setSavingEdit(false);
      }
      return;
    }

    if (!trimmed && attachments.length === 0) return;

    const currentBody = trimmed;
    const currentReply = replyTo?.id ?? null;
    const currentAttachments = attachments;

    setBody("");
    setAttachments([]);
    setEmojiOpen(false);
    onCancelReply();
    onTyping(false);

    await onSend(currentBody, currentReply, currentAttachments);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
      return;
    }

    if (e.key === "Escape") {
      if (editingMessage) {
        e.preventDefault();
        setBody("");
        onCancelEdit();
        return;
      }
      if (replyTo) {
        e.preventDefault();
        onCancelReply();
      }
      return;
    }

    if (e.key === "ArrowUp" && body.trim() === "" && !editingMessage) {
      e.preventDefault();
      onRequestEditLast();
    }
  }

  const canSend =
    !disabled &&
    !processingImages &&
    !savingEdit &&
    (body.trim().length > 0 || (!editingMessage && attachments.length > 0));

  return (
    <div
      className={cn(
        "shrink-0 border-t border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-3 py-2.5 sm:px-4 sm:py-3",
        dragActive && "ring-2 ring-inset ring-[var(--md-primary)] bg-[var(--md-primary-container)]/30"
      )}
      onDragOver={(e) => {
        if (disabled || editingMessage) return;
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragActive(true);
        }
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        setDragActive(false);
        if (disabled || editingMessage) return;
        if (e.dataTransfer.files.length > 0) {
          e.preventDefault();
          void handleFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Reply / Edit Banner */}
      {editingMessage && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-[12px] bg-[var(--md-surface-container)] px-3 py-1.5 text-xs">
          <div className="min-w-0">
            <span className="font-medium text-[var(--md-primary)]">
              Editing message
            </span>
            <p className="truncate text-[var(--md-on-surface-variant)]">
              {editingMessage.body || "Photo message"}
            </p>
          </div>
          <IconButton
            label="Cancel editing"
            tooltip={false}
            onClick={() => {
              setBody("");
              onCancelEdit();
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {!editingMessage && replyTo && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-[12px] border-s-2 border-[var(--md-primary)] bg-[var(--md-surface-container)] px-3 py-1.5 text-xs">
          <div className="min-w-0">
            <span className="font-medium text-[var(--md-primary)]">
              {pick("Replying to", "جواب دے رہے ہیں:")}{" "}
              {replyTo.sender_id === userId ? pick("You", "آپ") : otherUserName}
            </span>
            <p className="truncate text-[var(--md-on-surface-variant)]">
              {replyTo.body || pick("Photo attachment", "تصویر")}
            </p>
          </div>
          <IconButton
            label={t("common.cancel")}
            tooltip={false}
            onClick={onCancelReply}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </div>
      )}

      {/* Pending image attachment previews */}
      {attachments.length > 0 && (
        <div className="mb-2 space-y-1.5">
          <div className="flex flex-wrap gap-2">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative flex items-center gap-2 rounded-[12px] border border-[var(--md-outline-variant)] bg-[var(--md-surface-container)] p-1.5 pr-8"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={att.previewUrl}
                  alt={att.name}
                  className="h-12 w-12 rounded-[8px] object-cover"
                />
                <div className="min-w-0 text-xs">
                  <p className="max-w-[140px] truncate font-medium text-[var(--md-on-surface)]">
                    {att.name}
                  </p>
                  <p className="tabular-nums text-[var(--md-on-surface-variant)]">
                    {formatBytesCompact(att.originalSize)} to{" "}
                    {formatBytesCompact(att.compressedSize)}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${att.name}`}
                  onClick={() => removeAttachment(att.id)}
                  className="absolute right-1.5 top-1.5 rounded-full p-1 text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface)] hover:text-[var(--md-on-surface)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[var(--md-on-surface-variant)]">
            Photos are resized and EXIF/GPS metadata is stripped before upload.
          </p>
        </div>
      )}

      {/* Pill composer row */}
      <div
        ref={emojiPanelRef}
        className={cn(
          "relative flex items-end gap-1.5 rounded-[28px] bg-[var(--md-surface-container-high)] px-2 py-1.5",
          disabled && "opacity-60"
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void handleFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        <IconButton
          label={t("chat.attachImage")}
          tooltip={!disabled}
          tooltipSide="top"
          disabled={disabled || Boolean(editingMessage) || processingImages}
          onClick={() => fileInputRef.current?.click()}
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </IconButton>

        <textarea
          ref={textareaRef}
          rows={1}
          disabled={disabled}
          maxLength={CHAT_MAX_BODY_LENGTH}
          aria-label={disabled ? disabledReason : t("chat.typeMessage")}
          placeholder={
            disabled
              ? disabledReason || t("chat.lockedChat")
              : t("chat.typeMessage")
          }
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (!editingMessage && e.target.value.trim().length > 0) {
              onTyping(true);
            }
          }}
          onBlur={() => onTyping(false)}
          onKeyDown={handleKeyDown}
          onPaste={(e) => {
            if (disabled || editingMessage) return;
            const pastedFiles: File[] = [];
            for (const item of Array.from(e.clipboardData?.items ?? [])) {
              if (item.kind === "file" && item.type.startsWith("image/")) {
                const f = item.getAsFile();
                if (f) pastedFiles.push(f);
              }
            }
            if (pastedFiles.length > 0) {
              e.preventDefault();
              void handleFiles(pastedFiles);
            }
          }}
          className="h-9 max-h-36 min-h-[36px] flex-1 resize-none overflow-y-hidden border-0 bg-transparent py-1.5 text-sm leading-5 text-[var(--md-on-surface)] placeholder:text-[var(--text-placeholder)] focus:outline-none focus-visible:outline-none disabled:cursor-not-allowed"
        />

        {body.length >= CHAT_COUNTER_VISIBLE_AFTER && (
          <span className="self-center px-1 text-xs tabular-nums text-[var(--md-on-surface-variant)]">
            {body.length}/{CHAT_MAX_BODY_LENGTH}
          </span>
        )}

        <IconButton
          label="Insert emoji"
          tooltip={!disabled}
          tooltipSide="top"
          disabled={disabled}
          aria-expanded={emojiOpen}
          onClick={() => setEmojiOpen((prev) => !prev)}
        >
          <Smile className="h-5 w-5" aria-hidden="true" />
        </IconButton>

        <button
          type="button"
          aria-label={editingMessage ? "Save edit" : "Send message"}
          disabled={!canSend}
          onClick={() => void handleSubmit()}
          className={cn(
            "chat-state-layer inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
            canSend
              ? "bg-[var(--md-primary)] text-[var(--md-on-primary)]"
              : "text-[var(--md-on-surface-variant)] opacity-50 cursor-not-allowed"
          )}
        >
          <SendHorizontal className="rtl-flip h-5 w-5" aria-hidden="true" />
        </button>

        {/* Keyboard-accessible emoji picker */}
        {emojiOpen && (
          <div
            role="dialog"
            aria-label="Emoji picker"
            className="dash-popover-in absolute bottom-full end-0 z-50 mb-2 max-h-72 w-72 overflow-y-auto rounded-[16px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] p-3 shadow-[var(--shadow-popover)]"
          >
            <div className="space-y-3">
              {COMPOSER_EMOJI_GROUPS.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-8 gap-1">
                    {group.items.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => insertEmoji(em)}
                        className="chat-state-layer flex h-8 w-8 items-center justify-center rounded-[8px] text-lg"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
