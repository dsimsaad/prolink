"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ResponsiveContainer } from "recharts";
import { BarChart3 } from "lucide-react";
import { cn } from "@/components/ui/cn";

export const ANALYTICS_COLORS = {
  primary: "#0B5D3B",
  positive: "#22C55E",
  pending: "#F59E0B",
  neutral: "#94A3B8",
  grid: "#E5E7EB",
  axis: "#64748B",
} as const;

const exactPkrFormatter = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 0,
});

export function formatPkrExact(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `PKR ${exactPkrFormatter.format(safe)}`;
}

export function formatPkrCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1_000_000) {
    const m = safe / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (Math.abs(safe) >= 1_000) {
    const k = safe / 1_000;
    return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${Math.round(safe)}`;
}

export function AnalyticsSectionHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 sm:flex-row sm:items-center",
        className
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="h-4 w-1 shrink-0 rounded-full bg-[#0B5D3B]"
          />
          <h2 className="text-base font-semibold tracking-tight text-gray-900">
            {title}
          </h2>
        </div>
        <p className="mt-1 text-[13px] text-gray-500">{subtitle}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function AnalyticsKpiCard({
  label,
  value,
  subtitle,
  icon,
  tone = "default",
  badge,
}: {
  label: string;
  value: ReactNode;
  subtitle: string;
  icon: ReactNode;
  tone?: "default" | "positive" | "amber";
  badge?: ReactNode;
}) {
  const isAmber = tone === "amber";
  const isPositive = tone === "positive";

  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border p-5 transition-shadow duration-200 hover:shadow-sm",
        isAmber
          ? "border-amber-200/90 bg-amber-50/45"
          : "border-gray-200/80 bg-white"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "text-[13px] font-medium",
            isAmber ? "text-amber-900/90" : "text-gray-500"
          )}
        >
          {label}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
            isAmber
              ? "bg-amber-100/90 text-[#B45309]"
              : isPositive
                ? "bg-emerald-50 text-[#22C55E]"
                : "bg-[#0B5D3B]/10 text-[#0B5D3B]"
          )}
        >
          {icon}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-2">
        <div
          className={cn(
            "text-2xl font-bold tracking-tight tabular-nums",
            isAmber ? "text-amber-950" : "text-gray-900"
          )}
        >
          {value}
        </div>
        {badge}
      </div>

      <p
        className={cn(
          "mt-1.5 text-xs",
          isAmber ? "text-amber-800/80" : "text-gray-500"
        )}
      >
        {subtitle}
      </p>
    </div>
  );
}

export function AnalyticsChartCard({
  title,
  subtitle,
  headerRight,
  className,
  children,
}: {
  title: string;
  subtitle: string;
  headerRight?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(11,93,59,0.03)]",
        className
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-4 w-1 shrink-0 rounded-full bg-[#0B5D3B]"
            />
            <h3 className="text-[15px] font-semibold text-gray-900">{title}</h3>
          </div>
          <p className="mt-0.5 text-xs text-gray-500">{subtitle}</p>
        </div>
        {headerRight && <div className="shrink-0">{headerRight}</div>}
      </div>
      <div className="min-w-0 w-full">{children}</div>
    </div>
  );
}

export function AnalyticsChartFrame({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        className="h-[280px] w-full animate-pulse rounded-xl bg-[#F8FAF9]"
      />
    );
  }

  return (
    <div className="h-[280px] w-full min-w-0">
      <ResponsiveContainer width="100%" height={280}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

export function AnalyticsEmptyChart({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-gray-200/90 bg-[#F8FAF9] px-5 text-center">
      <div
        aria-hidden="true"
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[#0B5D3B]/10 text-[#0B5D3B]"
      >
        {icon ?? <BarChart3 className="h-5 w-5" />}
      </div>
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      <p className="mt-1 max-w-xs text-xs leading-relaxed text-gray-500">
        {description}
      </p>
    </div>
  );
}

export interface TooltipPayloadItem {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

export function AnalyticsTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  label?: string | number;
  valueFormatter?: (value: number, dataKey: string) => string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-gray-100 bg-white px-3.5 py-2.5 text-xs shadow-lg">
      {label !== undefined && label !== "" && (
        <p className="mb-1.5 font-semibold text-gray-900">{String(label)}</p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const numericVal = Number(entry.value ?? 0);
          const key = String(entry.dataKey ?? entry.name ?? idx);
          const formatted = valueFormatter
            ? valueFormatter(numericVal, key)
            : numericVal.toLocaleString("en-PK");

          return (
            <div
              key={`${key}-${idx}`}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-gray-600">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color ?? ANALYTICS_COLORS.primary }}
                />
                <span>{String(entry.name ?? key)}</span>
              </span>
              <span className="font-semibold tabular-nums text-gray-900">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
