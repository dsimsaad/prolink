import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export interface TimelineItem {
  id: string;
  title: string;
  badge?: ReactNode;
  note?: string | null;
  meta?: string | null;
  timestamp: string;
}

export function Timeline({
  items,
  className,
}: {
  items: TimelineItem[];
  className?: string;
}) {
  return (
    <ol
      className={cn(
        "relative ms-2 space-y-4 border-s border-[var(--border)] ps-5",
        className
      )}
    >
      {items.map((item, idx) => (
        <li key={item.id} className="relative text-sm">
          <span
            aria-hidden="true"
            className={cn(
              "absolute -start-[25px] top-1.5 h-2 w-2 rounded-full",
              idx === 0 ? "bg-[var(--primary)]" : "bg-[var(--border-strong)]"
            )}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-[var(--text)]">{item.title}</span>
            {item.badge}
          </div>
          {item.meta && (
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
              {item.meta}
            </p>
          )}
          {item.note && (
            <p className="mt-1 text-[13px] text-[var(--text)]">{item.note}</p>
          )}
          <p className="mt-1 text-xs tabular-nums text-[var(--text-muted)]">
            {item.timestamp}
          </p>
        </li>
      ))}
    </ol>
  );
}
