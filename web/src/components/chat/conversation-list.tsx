"use client";

import { useMemo, useState } from "react";
import { MessageSquare, Search, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { CountBadge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInboxTimestamp } from "@/lib/chat/format-time";
import type { ChatConversationSummary } from "@/lib/chat/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface ConversationListProps {
  conversations: ChatConversationSummary[];
  selectedConversationId: string | null;
  userId: string;
  portal: "customer" | "professional";
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  onSelect: (conversationId: string) => void;
  onRetry: () => void;
  onLoadMore: () => void;
}

export function ConversationList({
  conversations,
  selectedConversationId,
  userId,
  portal,
  loading,
  loadingMore,
  hasMore,
  error,
  onSelect,
  onRetry,
  onLoadMore,
}: ConversationListProps) {
  const { t, pick } = useLanguage();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const unreadConversationCount = useMemo(
    () => conversations.filter((c) => c.unread_count > 0).length,
    [conversations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter === "unread" && c.unread_count === 0) return false;
      if (!q) return true;
      return (
        c.other_user_name.toLowerCase().includes(q) ||
        c.job_title.toLowerCase().includes(q) ||
        (c.last_message_preview ?? "").toLowerCase().includes(q)
      );
    });
  }, [conversations, filter, search]);

  const jobsHref = portal === "professional" ? "/pro/jobs" : "/dashboard/jobs";

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--md-surface)]">
      {/* Search + filter chips header */}
      <div className="shrink-0 space-y-3 border-b border-[var(--md-outline-variant)] px-4 py-3.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
            aria-hidden="true"
          />
          <label htmlFor="chat-inbox-search" className="sr-only">
            {t("chat.searchPlaceholder")}
          </label>
          <input
            id="chat-inbox-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("chat.searchPlaceholder")}
            className="h-10 w-full rounded-full bg-[var(--md-surface-container-high)] ps-10 pe-9 text-base sm:text-sm text-[var(--md-on-surface)] placeholder:text-[var(--text-placeholder)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--md-primary)]"
          />
          {search && (
            <button
              type="button"
              aria-label={t("common.clear")}
              onClick={() => setSearch("")}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2" role="group" aria-label={t("common.filter")}>
          <button
            type="button"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
            className={cn(
              "chat-state-layer inline-flex h-8 items-center rounded-full px-3.5 text-xs font-medium",
              filter === "all"
                ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                : "border border-[var(--md-outline-variant)] bg-[var(--md-surface)] text-[var(--md-on-surface-variant)]"
            )}
          >
            {t("common.all")} ({conversations.length})
          </button>
          <button
            type="button"
            aria-pressed={filter === "unread"}
            onClick={() => setFilter("unread")}
            className={cn(
              "chat-state-layer inline-flex h-8 items-center rounded-full px-3.5 text-xs font-medium",
              filter === "unread"
                ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                : "border border-[var(--md-outline-variant)] bg-[var(--md-surface)] text-[var(--md-on-surface-variant)]"
            )}
          >
            {pick("Unread", "غیر پڑھے")} ({unreadConversationCount})
          </button>
        </div>
      </div>

      {/* Scrollable conversation items */}
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {loading ? (
          <div className="space-y-2 px-2 py-2" aria-label="Loading conversations">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 rounded-[16px] p-3">
                <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-2">
            <ErrorState
              title="Could not load conversations"
              message={error}
              onRetry={onRetry}
            />
          </div>
        ) : conversations.length === 0 ? (
          <EmptyState
            hideMascot
            iconTone="coral"
            icon={<MessageSquare className="h-6 w-6" />}
            title={t("chat.noConversations")}
            description={t("chat.noConversationsDesc")}
            action={
              <ButtonLink href={jobsHref} variant="secondary" size="sm">
                {t("shell.nav.myJobs")}
              </ButtonLink>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            hideMascot
            title={pick("No matching conversations", "کوئی متعلقہ گفتگو نہیں ملی")}
            description={pick(
              "Try a different search or switch back to All.",
              "کوئی اور لفظ تلاش کریں یا 'سب' پر واپس جائیں۔"
            )}
          />
        ) : (
          <ul role="list" className="space-y-1">
            {filtered.map((conv) => {
              const selected = conv.id === selectedConversationId;
              const isUnread = conv.unread_count > 0;
              const sentByMe = conv.last_message_sender_id === userId;
              const rawPreview = conv.last_message_preview;
              const previewText =
                rawPreview === null
                  ? pick("No messages yet", "ابھی کوئی پیغام نہیں")
                  : rawPreview === ""
                    ? pick("Message deleted", "پیغام حذف کر دیا گیا")
                    : sentByMe
                      ? `${pick("You", "آپ")}: ${rawPreview}`
                      : rawPreview;

              return (
                <li key={conv.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(conv.id)}
                    aria-current={selected ? "true" : undefined}
                    className={cn(
                      "chat-state-layer flex min-h-[72px] w-full items-center gap-3 rounded-[16px] px-3 py-2.5 text-start",
                      selected
                        ? "bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)]"
                        : "bg-transparent text-[var(--md-on-surface)]"
                    )}
                  >
                    <Avatar name={conv.other_user_name} size="md" />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-base leading-6",
                            isUnread
                              ? "font-semibold text-[var(--md-on-surface)]"
                              : "font-medium text-[var(--md-on-surface)]"
                          )}
                        >
                          {conv.other_user_name}
                        </span>
                        <span className="shrink-0 text-xs leading-4 tabular-nums text-[var(--md-on-surface-variant)]">
                          {formatInboxTimestamp(
                            conv.last_message_at ?? conv.created_at
                          )}
                        </span>
                      </div>

                      <p className="truncate text-xs leading-4 text-[var(--md-on-surface-variant)]">
                        {conv.job_title}
                      </p>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={cn(
                            "truncate text-[13px] leading-5",
                            isUnread
                              ? "font-semibold text-[var(--md-on-surface)]"
                              : "text-[var(--md-on-surface-variant)]"
                          )}
                        >
                          {previewText}
                        </p>
                        {isUnread && (
                          <>
                            <span className="sr-only">unread</span>
                            <CountBadge
                              count={conv.unread_count}
                              label={`${conv.unread_count} unread messages`}
                            />
                          </>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}

            {hasMore && (
              <li className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="chat-state-layer inline-flex h-9 items-center rounded-full border border-[var(--md-outline-variant)] px-4 text-xs font-medium text-[var(--md-primary)] disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : "Load more conversations"}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
