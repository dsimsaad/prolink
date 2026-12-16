"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { XpEventType } from "@/lib/levels/xp";

export interface XpStarAnimationPayload {
  /** Unique key to deduplicate replays (e.g. xpEventId or `job:<id>`) */
  eventKey: string;
  eventType: XpEventType;
  xpDelta: number;
  xpAfter?: number;
  levelBefore?: number;
  levelAfter?: number;
  rating?: number | null;
  jobTitle?: string | null;
  /** Optional callback fired when this popup starts displaying (e.g. to mark seen_at) */
  onShown?: () => void;
}

interface XpStarContextValue {
  triggerXpAnimation: (payload: XpStarAnimationPayload) => void;
}

const XpStarContext = createContext<XpStarContextValue>({
  triggerXpAnimation: () => {},
});

const XpStarOverlay = dynamic(
  () => import("./xp-star-overlay").then((m) => m.XpStarOverlay),
  { ssr: false }
);

export function useXpStarAnimation() {
  return useContext(XpStarContext).triggerXpAnimation;
}

const AUTO_DISMISS_MS = 4400;

export function XpStarProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<XpStarAnimationPayload[]>([]);
  const [active, setActive] = useState<XpStarAnimationPayload | null>(null);
  const seenKeysRef = useRef<Set<string>>(new Set());

  const triggerXpAnimation = useCallback((payload: XpStarAnimationPayload) => {
    if (!payload.eventKey || payload.xpDelta === 0) {
      payload.onShown?.();
      return;
    }

    const storageKey = `prolink:xp_star:${payload.eventKey}`;
    if (seenKeysRef.current.has(storageKey)) {
      payload.onShown?.();
      return;
    }
    try {
      if (window.localStorage.getItem(storageKey) === "1") {
        seenKeysRef.current.add(storageKey);
        payload.onShown?.();
        return;
      }
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage errors
    }
    seenKeysRef.current.add(storageKey);

    setQueue((prev) => [...prev, payload]);
  }, []);

  useEffect(() => {
    if (active || queue.length === 0) return;
    const [next, ...rest] = queue;
    const timer = window.setTimeout(() => {
      setActive(next);
      setQueue(rest);
      next.onShown?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [active, queue]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => {
      setActive(null);
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActive(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  const close = useCallback(() => setActive(null), []);
  const contextValue = useMemo(
    () => ({ triggerXpAnimation }),
    [triggerXpAnimation]
  );

  return (
    <XpStarContext.Provider value={contextValue}>
      {children}
      {active && <XpStarOverlay active={active} onClose={close} />}
    </XpStarContext.Provider>
  );
}
