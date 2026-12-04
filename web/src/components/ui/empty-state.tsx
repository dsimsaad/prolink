"use client";

import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button } from "@/components/ui/button";
import { GeckoMascot, type MascotPose } from "@/components/ui/gecko-mascot";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function EmptyState({
  icon,
  mascotPose = "search",
  hideMascot = false,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  mascotPose?: MascotPose;
  hideMascot?: boolean;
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
      {!hideMascot ? (
        <div className="mb-3" aria-hidden="true">
          <GeckoMascot
            pose={mascotPose}
            animation={mascotPose === "search" ? "scan" : "float"}
            size={104}
          />
        </div>
      ) : (
        icon && (
          <div
            className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#E6F4EA] to-[#DFF7F5] text-[#0F6B3E] ring-4 ring-[#0F6B3E]/5"
            aria-hidden="true"
          >
            {icon}
          </div>
        )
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
  title,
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
  const { t } = useLanguage();
  const resolvedTitle = title ?? t("common.unableToLoad");
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center",
        className
      )}
    >
      <div className="mb-2" aria-hidden="true">
        <GeckoMascot pose="confused" animation="breathe" size={88} />
      </div>
      <h2 className="text-base font-semibold text-[var(--text)]">{resolvedTitle}</h2>
      <p className="mt-1 max-w-md text-sm text-[var(--text-muted)]">{message}</p>
      {showWakingHint && (
        <p className="mt-1.5 text-[13px] text-[var(--text-muted)]">
          {t("common.serverWakingHint")}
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
              {t("common.retry")}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
