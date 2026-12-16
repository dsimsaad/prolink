"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import type { SupportPortal } from "@/lib/support/types";

const LazySupportChatWidget = dynamic(
  () =>
    import("./support-chat-widget").then((mod) => mod.SupportChatWidget),
  { ssr: false }
);

interface NetworkInfo {
  saveData?: boolean;
}

/**
 * Defers loading the 32 KB SupportChatWidget bundle (and its 3 Supabase queries +
 * Realtime channel) until user intent (hover/focus/click) or browser idle time.
 */
export function SupportChatLauncher({
  portal,
  userId,
  hidden = false,
}: {
  portal: SupportPortal;
  userId: string;
  hidden?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const [openOnMount, setOpenOnMount] = useState(false);

  useEffect(() => {
    if (mounted || hidden || !userId) return;
    const saveData = Boolean(
      (navigator as Navigator & { connection?: NetworkInfo }).connection
        ?.saveData
    );
    if (saveData) return;

    let idleId: number | null = null;
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        idleId = window.requestIdleCallback(
          () => {
            setMounted(true);
          },
          { timeout: 2000 }
        );
      } else {
        setMounted(true);
      }
    }, 4000);

    return () => {
      window.clearTimeout(timer);
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [mounted, hidden, userId]);

  if (hidden || !userId) {
    return null;
  }

  if (mounted) {
    return (
      <LazySupportChatWidget
        portal={portal}
        userId={userId}
        hidden={hidden}
        initialOpen={openOnMount}
      />
    );
  }

  return (
    <button
      type="button"
      onMouseEnter={() => setMounted(true)}
      onFocus={() => setMounted(true)}
      onClick={() => {
        setOpenOnMount(true);
        setMounted(true);
      }}
      aria-expanded={false}
      aria-label="Open live support chat"
      className="fixed bottom-20 end-4 sm:bottom-6 sm:end-6 z-40 inline-flex h-13 w-13 items-center justify-center rounded-full bg-[var(--brand)] text-white shadow-[var(--shadow-popover)] transition-transform duration-150 hover:scale-105 hover:bg-[var(--brand-hover)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
    >
      <MessageCircle className="h-6 w-6" aria-hidden="true" />
    </button>
  );
}
