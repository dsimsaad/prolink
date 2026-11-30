"use client";

import { useCallback, type MouseEvent } from "react";

/**
 * Lightweight M3 pointer-origin ripple effect (CSS keyframes, 400ms).
 * Automatically no-ops when prefers-reduced-motion: reduce is active.
 */
export function useRipple() {
  return useCallback((e: MouseEvent<HTMLElement>) => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const host = e.currentTarget;
    if (host.hasAttribute("disabled") || host.getAttribute("aria-disabled") === "true") {
      return;
    }

    const rect = host.getBoundingClientRect();
    const diameter = Math.max(rect.width, rect.height) * 2;
    const radius = diameter / 2;

    const clientX = e.clientX || rect.left + rect.width / 2;
    const clientY = e.clientY || rect.top + rect.height / 2;

    const wave = document.createElement("span");
    wave.className = "md-ripple-wave";
    wave.setAttribute("aria-hidden", "true");
    wave.style.width = `${diameter}px`;
    wave.style.height = `${diameter}px`;
    wave.style.left = `${clientX - rect.left - radius}px`;
    wave.style.top = `${clientY - rect.top - radius}px`;

    host.appendChild(wave);
    window.setTimeout(() => {
      wave.remove();
    }, 440);
  }, []);
}
