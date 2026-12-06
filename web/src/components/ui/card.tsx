import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export function Card({
  padding = "default",
  className,
  children,
}: {
  padding?: "default" | "none";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[0_6px_22px_-10px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-shadow duration-200 hover:shadow-[0_12px_28px_-10px_color-mix(in_srgb,_var(--brand)_12%,_transparent)]",
        padding === "default" ? "p-4 sm:p-5" : "",
        className
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3",
        className
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-4 w-1 shrink-0 rounded-full bg-[var(--secondary)]"
          />
          <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
        </div>
        {description && (
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardDivider({ className }: { className?: string }) {
  return <hr className={cn("my-4 border-0 border-t border-[var(--border)]", className)} />;
}
