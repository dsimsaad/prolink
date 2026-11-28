import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-4 py-10 text-center",
        className
      )}
    >
      {icon && (
        <div
          className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#E6F4EA] to-[#DFF7F5] text-[#0F6B3E] ring-4 ring-[#0F6B3E]/5"
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load this view",
  message,
  onRetry,
  showWakingHint = false,
  secondaryAction,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  showWakingHint?: boolean;
  secondaryAction?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center",
        className
      )}
    >
      <div
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--danger-soft)] text-[var(--danger)]"
        aria-hidden="true"
      >
        <AlertCircle className="h-6 w-6" />
      </div>
      <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">{message}</p>
      {showWakingHint && (
        <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">
          The server may be waking up. This can take up to a minute.
        </p>
      )}
      {(onRetry || secondaryAction) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          {onRetry && (
            <Button
              variant="primary"
              size="sm"
              onClick={onRetry}
              icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            >
              Try again
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
