import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export interface KeyValueItem {
  label: string;
  value: ReactNode;
}

export function KeyValueList({
  items,
  columns = 1,
  className,
}: {
  items: KeyValueItem[];
  columns?: 1 | 2;
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "grid gap-x-6 gap-y-3",
        columns === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
        className
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="border-b border-[var(--border)] pb-2.5 last:border-b-0 last:pb-0"
        >
          <dt className="text-[13px] text-[var(--text-muted)]">{item.label}</dt>
          <dd className="mt-0.5 text-sm font-medium text-[var(--text)] break-words">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
