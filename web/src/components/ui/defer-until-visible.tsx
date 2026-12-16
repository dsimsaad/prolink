"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface NetworkInfo {
  saveData?: boolean;
  effectiveType?: string;
}

function isDataSaverActive(): boolean {
  if (typeof navigator === "undefined") return false;
  const conn = (navigator as Navigator & { connection?: NetworkInfo }).connection;
  return Boolean(conn?.saveData);
}

/**
 * Defers mounting heavy below-the-fold subtrees (e.g. Recharts chunks) until
 * the host approaches the viewport (`rootMargin`), with an optional idle
 * background fallback so sections warm quietly if the user stays on the page.
 */
export function DeferUntilVisible({
  children,
  fallback = null,
  rootMargin = "240px 0px",
  idleFallbackMs,
  minHeight,
  className,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  rootMargin?: string;
  idleFallbackMs?: number;
  minHeight?: number;
  className?: string;
}) {
  const [ready, setReady] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (ready) return;

    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setReady(true), 0);
      return () => window.clearTimeout(timer);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );
    observer.observe(node);

    let idleTimer: number | null = null;
    let idleId: number | null = null;

    if (idleFallbackMs && !isDataSaverActive()) {
      idleTimer = window.setTimeout(() => {
        if (typeof window.requestIdleCallback === "function") {
          idleId = window.requestIdleCallback(
            () => {
              setReady(true);
              observer.disconnect();
            },
            { timeout: 1500 }
          );
        } else {
          setReady(true);
          observer.disconnect();
        }
      }, idleFallbackMs);
    }

    return () => {
      observer.disconnect();
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [ready, rootMargin, idleFallbackMs]);

  return (
    <div
      ref={hostRef}
      className={className}
      style={!ready && minHeight ? { minHeight } : undefined}
    >
      {ready ? children : fallback}
    </div>
  );
}
