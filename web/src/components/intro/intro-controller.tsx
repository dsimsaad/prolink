"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    __prolinkIntroStart?: number;
  }
}

/**
 * Renders the SSR `.intro-overlay` and coordinates its one-time exit timeline.
 * Uses React state (`removed`) to unmount the overlay cleanly so React's DOM
 * reconciliation never loses track of sibling nodes during client navigation.
 */
export function IntroController() {
  const [removed, setRemoved] = useState(false);
  const [exiting, setExiting] = useState(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const overlay = overlayRef.current;

    const finish = () => {
      root.dataset.intro = "done";
      setRemoved(true);
      window.dispatchEvent(new Event("prolink:intro-done"));
    };

    if (root.dataset.intro !== "on" || !overlay) {
      finish();
      return;
    }

    const start = window.__prolinkIntroStart ?? performance.now();
    let exited = false;
    let finished = false;
    let loadDone = document.readyState === "complete";
    let minDone = performance.now() - start >= 600;

    let exitFallbackTimer: number | null = null;

    const complete = () => {
      if (finished) return;
      finished = true;
      if (exitFallbackTimer !== null) {
        window.clearTimeout(exitFallbackTimer);
        exitFallbackTimer = null;
      }
      finish();
    };

    const startExit = () => {
      if (exited) return;
      exited = true;
      setExiting(true);
      const panel = panelRef.current;
      const onEnd = (e: TransitionEvent) => {
        if (e.propertyName === "transform") {
          panel?.removeEventListener("transitionend", onEnd);
          complete();
        }
      };
      panel?.addEventListener("transitionend", onEnd);
      exitFallbackTimer = window.setTimeout(complete, 700);
    };

    const maybeExit = () => {
      if (minDone && loadDone) startExit();
    };

    const minTimer = window.setTimeout(() => {
      minDone = true;
      maybeExit();
    }, Math.max(0, 600 - (performance.now() - start)));

    const maxTimer = window.setTimeout(() => {
      loadDone = true;
      minDone = true;
      startExit();
    }, Math.max(0, 1200 - (performance.now() - start)));

    const onLoad = () => {
      loadDone = true;
      maybeExit();
    };

    if (!loadDone) {
      window.addEventListener("load", onLoad, { once: true });
    } else {
      maybeExit();
    }

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      if (exitFallbackTimer !== null) {
        window.clearTimeout(exitFallbackTimer);
      }
      window.removeEventListener("load", onLoad);
    };
  }, []);

  if (removed) return null;

  return (
    <div
      ref={overlayRef}
      className={exiting ? "intro-overlay is-exiting" : "intro-overlay"}
      aria-hidden="true"
      role="presentation"
    >
      <div ref={panelRef} className="intro-panel">
        <div className="intro-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logo-white.png?v=6"
            alt=""
            width={200}
            height={78}
            className="intro-logo"
            decoding="async"
          />
          <div className="intro-progress-track">
            <div className="intro-progress-fill" />
          </div>
        </div>
      </div>
    </div>
  );
}
