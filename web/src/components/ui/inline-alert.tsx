"use client";

import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { SleepingGecko } from "@/components/ui/gecko-mascot";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export type AlertTone = "info" | "warning" | "danger" | "success";

const TONE_MAP: Record<
  AlertTone,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: "border-[var(--info)]/25 bg-[var(--info-soft)] text-[var(--text)]",
    iconColor: "text-[var(--info)]",
    Icon: Info,
  },
  warning: {
    container:
      "border-[var(--warning)]/25 bg-[var(--warning-soft)] text-[var(--text)]",
    iconColor: "text-[var(--warning)]",
    Icon: AlertTriangle,
  },
  danger: {
    container:
      "border-[var(--danger)]/25 bg-[var(--danger-soft)] text-[var(--danger)]",
    iconColor: "text-[var(--danger)]",
    Icon: AlertCircle,
  },
  success: {
    container:
      "border-[var(--success)]/25 bg-[var(--success-soft)] text-[var(--text)]",
    iconColor: "text-[var(--success)]",
    Icon: CheckCircle2,
  },
};

export function InlineAlert({
  tone = "info",
  title,
  children,
  action,
  role,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
  className?: string;
}) {
  const { container, iconColor, Icon } = TONE_MAP[tone];
  const resolvedRole = role ?? (tone === "danger" ? "alert" : "status");

  return (
    <div
      role={resolvedRole}
      className={cn(
        "flex flex-col justify-between gap-3 rounded-[var(--radius-control)] border px-4 py-3 text-sm sm:flex-row sm:items-center",
        container,
        className
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor)} aria-hidden="true" />
        <div className="min-w-0">
          {title && <p className="font-semibold">{title}</p>}
          <div className={cn(title ? "mt-0.5 text-[13px]" : "")}>{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function WakingServerAlert({ visible }: { visible: boolean }) {
  const { t } = useLanguage();
  if (!visible) return null;

  return (
    <InlineAlert tone="warning" role="status">
      <span className="inline-flex items-center gap-2.5">
        <SleepingGecko size={40} />
        <span>{t("common.serverWakingHint")}</span>
      </span>
    </InlineAlert>
  );
}
