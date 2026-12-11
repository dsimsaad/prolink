"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { CHAT_SEARCH_LIMIT } from "@/lib/chat/config";
import { formatChatTime } from "@/lib/chat/format-time";
import { IconButton } from "@/components/ui/button";
import { useDebouncedValue } from "@/components/ui/data-table";

interface SearchHit {
  id: string;
  seq: number;
  sender_id: string;
  body: string;
  created_at: string;
}

interface ThreadSearchProps {
  conversationId: string;
  userId: string;
  otherUserName: string;
  onSelectResult: (messageId: string, seq: number) => void;
  onClose: () => void;
}

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function ThreadSearch({
  conversationId,
  userId,
  otherUserName,
  onSelectResult,
  onClose,
}: ThreadSearchProps) {
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 250);
  const [results, setResults] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const clean = debounced.trim();
    if (!clean) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setSearching(true);
      void (async () => {
        const supabase = createClient();
        const pattern = `%${escapeIlikePattern(clean)}%`;
        const { data } = await supabase
          .from("messages")
          .select("id, seq, sender_id, body, created_at")
          .eq("conversation_id", conversationId)
          .is("deleted_at", null)
          .ilike("body", pattern)
          .order("seq", { ascending: false })
          .limit(CHAT_SEARCH_LIMIT);

        if (!active) return;
        setResults(
          (data ?? []).map((r) => ({
            id: String(r.id),
            seq: Number(r.seq),
            sender_id: String(r.sender_id),
            body: String(r.body),
            created_at: String(r.created_at),
          }))
        );
        setSearching(false);
      })();
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [conversationId, debounced]);

  const hasQuery = debounced.trim().length > 0;
  const visibleResults = hasQuery ? results : [];
  const isSearching = hasQuery && searching;

  return (
    <div className="shrink-0 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-4 py-2.5">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--md-on-surface-variant)]"
            aria-hidden="true"
          />
          <label htmlFor="chat-thread-search" className="sr-only">
            Search messages in this conversation
          </label>
          <input
            id="chat-thread-search"
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages in this conversation..."
            className="h-9 w-full rounded-full bg-[var(--md-surface-container-high)] pl-9 pr-4 text-base sm:text-sm text-[var(--md-on-surface)] placeholder:text-[var(--text-placeholder)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--md-primary)]"
          />
        </div>
        <IconButton label="Close search" tooltip={false} onClick={onClose}>
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>

      {hasQuery && (
        <div className="mt-2 max-h-56 overflow-y-auto rounded-[12px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)]">
          {isSearching ? (
            <p className="px-3 py-2.5 text-xs text-[var(--md-on-surface-variant)]">
              Searching...
            </p>
          ) : visibleResults.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-[var(--md-on-surface-variant)]">
              No matching messages found.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--md-outline-variant)]">
              {visibleResults.map((hit) => {
                const senderName =
                  hit.sender_id === userId ? "You" : otherUserName;
                return (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onClick={() => onSelectResult(hit.id, hit.seq)}
                      className="chat-state-layer flex w-full flex-col gap-0.5 px-3 py-2 text-left"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[var(--md-on-surface)]">
                          {senderName}
                        </span>
                        <span className="tabular-nums text-[var(--md-on-surface-variant)]">
                          {formatChatTime(hit.created_at)}
                        </span>
                      </div>
                      <p className="line-clamp-1 text-xs text-[var(--md-on-surface-variant)]">
                        {hit.body}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
