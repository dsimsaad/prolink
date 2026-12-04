"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Tooltip({
  label,
  side = "bottom",
  children,
  className,
}: {
  label: string;
  side?: "left" | "right" | "bottom" | "top";
  children: ReactNode;
  className?: string;
}) {
  const positionClass =
    side === "right"
      ? "left-full top-1/2 -translate-y-1/2 ml-2"
      : side === "left"
        ? "right-full top-1/2 -translate-y-1/2 mr-2"
        : side === "top"
          ? "bottom-full left-1/2 -translate-x-1/2 mb-1.5"
          : "top-full left-1/2 -translate-x-1/2 mt-1.5";

  return (
    <span className={cn("group/tooltip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute z-50 whitespace-nowrap rounded-full bg-[var(--text)] px-3 py-1 text-xs font-medium text-[var(--on-primary)] opacity-0 transition-opacity duration-150 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 motion-reduce:transition-none",
          positionClass
        )}
      >
        {label}
      </span>
    </span>
  );
}
