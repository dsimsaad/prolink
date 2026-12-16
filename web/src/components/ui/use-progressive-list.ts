"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface UseProgressiveListOptions {
  initialCount?: number;
  batchSize?: number;
  rootMargin?: string;
  resetKey?: string;
}

/**
 * Progressively reveals long client lists in batches as the user scrolls near
 * a sentinel element, keeping initial DOM size and image decoding lightweight.
 */
export function useProgressiveList<T>(
  items: readonly T[],
  options: UseProgressiveListOptions = {}
) {
  const {
    initialCount = 12,
    batchSize = 12,
    rootMargin = "320px 0px",
    resetKey = "",
  } = options;

  const [state, setState] = useState(() => ({
    key: resetKey,
    count: initialCount,
  }));

  const currentCount = state.key === resetKey ? state.count : initialCount;
  if (state.key !== resetKey) {
    setState({ key: resetKey, count: initialCount });
  }

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const totalCount = items.length;
  const clampedCount = Math.min(currentCount, totalCount);
  const hasMore = clampedCount < totalCount;

  const loadMore = useCallback(() => {
    setState((prev) => {
      const base = prev.key === resetKey ? prev.count : initialCount;
      if (base >= totalCount) return prev;
      return {
        key: resetKey,
        count: Math.min(totalCount, base + batchSize),
      };
    });
  }, [resetKey, initialCount, batchSize, totalCount]);

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(loadMore, 0);
      return () => window.clearTimeout(timer);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin }
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [hasMore, loadMore, rootMargin]);

  const visibleItems = useMemo(
    () => items.slice(0, clampedCount),
    [items, clampedCount]
  );

  return {
    visibleItems,
    hasMore,
    totalCount,
    sentinelRef,
    loadMore,
  };
}
