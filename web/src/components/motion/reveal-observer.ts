"use client";

/**
 * Single shared IntersectionObserver for all below-the-fold reveal elements.
 * - threshold: 0, rootMargin: "120px 0px 180px 0px" so sections start revealing
 *   just before entering the viewport instead of leaving blank space below.
 * - Each element animates ONCE and is immediately unobserved.
 * - Per-batch delay normalization strips dead delay from later rows/items
 *   while preserving stagger within a sibling batch entering together.
 * - Elements already in or above the viewport reveal immediately.
 * - 2.5s post-load safety timeout guarantees no element stays hidden.
 */

let sharedObserver: IntersectionObserver | null = null;
let safetyTimerId: number | null = null;
let reducedMotionMql: MediaQueryList | null = null;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  if (!reducedMotionMql) {
    reducedMotionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
  }
  return reducedMotionMql.matches;
}

function shouldSkipReveal(): boolean {
  if (typeof window === "undefined") return true;
  const root = document.documentElement;
  if (root.dataset.reveal === "skip" || root.dataset.saveData === "1") {
    return true;
  }
  if (prefersReducedMotion()) {
    return true;
  }
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } })
    .connection;
  if (conn?.saveData === true) return true;
  return false;
}

function revealElement(el: Element) {
  (el as HTMLElement).dataset.revealState = "visible";
}

function scheduleSafetyReveal() {
  if (typeof window === "undefined") return;
  if (safetyTimerId !== null) {
    window.clearTimeout(safetyTimerId);
  }

  const arm = () => {
    safetyTimerId = window.setTimeout(() => {
      safetyTimerId = null;
      const hidden = document.querySelectorAll<HTMLElement>(
        '[data-reveal-trigger="view"]:not([data-reveal-state="visible"])'
      );
      hidden.forEach(revealElement);
    }, 2500);
  };

  if (document.readyState === "complete") {
    arm();
  } else {
    window.addEventListener("load", arm, { once: true });
  }
}

function parseRevealDelayMs(el: HTMLElement): number {
  const raw = el.style.getPropertyValue("--reveal-delay").trim();
  if (!raw) return 0;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function getObserver(): IntersectionObserver | null {
  if (typeof window === "undefined" || !("IntersectionObserver" in window)) {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries, obs) => {
        const toReveal: HTMLElement[] = [];
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.bottom < 0) {
            toReveal.push(entry.target as HTMLElement);
            obs.unobserve(entry.target);
          }
        }

        if (toReveal.length === 0) return;

        // Normalize --reveal-delay per parent batch so items entering in later
        // scroll batches do not wait through cumulative earlier-row delays.
        const minDelayByParent = new Map<HTMLElement, number>();
        for (const el of toReveal) {
          const parent = el.parentElement;
          if (!parent) continue;
          const delay = parseRevealDelayMs(el);
          const currentMin = minDelayByParent.get(parent);
          if (currentMin === undefined || delay < currentMin) {
            minDelayByParent.set(parent, delay);
          }
        }

        for (const el of toReveal) {
          const parent = el.parentElement;
          const minDelay = parent ? (minDelayByParent.get(parent) ?? 0) : 0;
          if (minDelay > 0) {
            const normalized = Math.max(0, parseRevealDelayMs(el) - minDelay);
            el.style.setProperty("--reveal-delay", `${normalized}ms`);
          }
          revealElement(el);
        }
      },
      {
        threshold: 0,
        rootMargin: "120px 0px 180px 0px",
      }
    );
  }
  return sharedObserver;
}

export function observeRevealElement(el: HTMLElement): () => void {
  if (shouldSkipReveal()) {
    revealElement(el);
    return () => {};
  }

  scheduleSafetyReveal();

  const obs = getObserver();
  if (!obs) {
    revealElement(el);
    return () => {};
  }

  obs.observe(el);
  return () => {
    obs.unobserve(el);
  };
}
