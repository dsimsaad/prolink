"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { DeferUntilVisible } from "@/components/ui/defer-until-visible";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Sector,
  type PieSectorShapeProps,
} from "recharts";
import { BarChart3 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { StatAccent } from "@/components/ui/stat-card";
import {
  ANALYTICS_COLORS,
  CHART_SERIES_COLORS,
  formatNumberPk,
  formatPkrCompact,
  formatPkrExact,
  getSeriesColor,
  truncateLabel,
} from "@/lib/analytics/format";

export {
  ANALYTICS_COLORS,
  CHART_SERIES_COLORS,
  formatNumberPk,
  formatPkrCompact,
  formatPkrExact,
  getSeriesColor,
  truncateLabel,
};

/**
 * Splits a chart axis label at word and slash boundaries into at most
 * `maxLines` lines, each targeting `maxCharsPerLine` characters, without
 * ellipsis truncation.
 */
export function wrapChartTickLines(
  raw: string,
  maxCharsPerLine = 10,
  maxLines = 3
): string[] {
  const clean = raw
    .trim()
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ");
  if (!clean) return [""];
  if (clean.length <= maxCharsPerLine || maxLines <= 1) {
    return [clean];
  }

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (!current) {
      current = word;
      continue;
    }

    const candidate = `${current} ${word}`;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      lines.push(current);
      current = word;
    } else {
      // Final allowed line: append remaining words without mid-word chopping
      current = `${current} ${word}`;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}

/**
 * Computes the required Recharts XAxis height for multi-line wrapped labels
 * so tick text never touches the baseline or clips against the card bottom.
 */
export function computeWrappedXAxisHeight(
  labels: readonly string[],
  maxCharsPerLine = 10,
  maxLines = 3,
  lineHeight = 14,
  basePadding = 24
): number {
  let maxLineCount = 1;
  for (const label of labels) {
    const count = wrapChartTickLines(label, maxCharsPerLine, maxLines).length;
    if (count > maxLineCount) {
      maxLineCount = count;
    }
  }
  return Math.max(44, maxLineCount * lineHeight + basePadding);
}

/**
 * Computes a comfortable chart height for layout="vertical" bar charts
 * so multi-line Y-axis labels never crowd adjacent rows.
 */
export function computeVerticalChartHeight(
  rowCount: number,
  minHeight = 250,
  rowHeight = 42
): number {
  return Math.max(minHeight, rowCount * rowHeight + 28);
}

export interface WrappedTickProps {
  x?: number;
  y?: number;
  width?: number;
  visibleTicksCount?: number;
  payload?: { value?: string | number };
  maxCharsPerLine?: number;
  maxLines?: number;
  fontSize?: number;
  lineHeight?: number;
  fill?: string;
  fontWeight?: number | string;
}

export function WrappedXAxisTick({
  x = 0,
  y = 0,
  width,
  visibleTicksCount,
  payload,
  maxCharsPerLine = 10,
  maxLines = 3,
  fontSize = 11,
  lineHeight = 14,
  fill = ANALYTICS_COLORS.axis,
}: WrappedTickProps) {
  const text = String(payload?.value ?? "");
  const slotWidth =
    typeof width === "number" &&
    width > 0 &&
    typeof visibleTicksCount === "number" &&
    visibleTicksCount > 0
      ? width / visibleTicksCount
      : null;

  // Enforce a >= 14px horizontal gutter between neighboring tick columns
  const effectiveMaxChars = slotWidth
    ? Math.max(
        7,
        Math.min(
          maxCharsPerLine,
          Math.floor((slotWidth - 14) / (fontSize * 0.6))
        )
      )
    : maxCharsPerLine;

  const lines = wrapChartTickLines(text, effectiveMaxChars, maxLines);

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={fill}
        fontSize={fontSize}
        style={{ unicodeBidi: "plaintext" }}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={0} dy={index === 0 ? 0 : lineHeight}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

export function WrappedYAxisTick({
  x = 0,
  y = 0,
  payload,
  maxCharsPerLine = 18,
  maxLines = 2,
  fontSize = 12,
  lineHeight = 14,
  fill = "var(--text)",
  fontWeight = 500,
}: WrappedTickProps) {
  const text = String(payload?.value ?? "");
  const lines = wrapChartTickLines(text, maxCharsPerLine, maxLines);
  const startDy = -((lines.length - 1) * lineHeight) / 2 + 4;

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={-6}
        y={0}
        textAnchor="end"
        fill={fill}
        fontSize={fontSize}
        fontWeight={fontWeight}
        style={{ unicodeBidi: "plaintext" }}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={-6} dy={index === 0 ? startDy : lineHeight}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

const KPI_ACCENT_STYLES: Record<
  StatAccent,
  {
    cardBorder: string;
    hoverBorder: string;
    valueText: string;
    labelText: string;
    iconBg: string;
    iconText: string;
  }
> = {
  emerald: {
    cardBorder: "border-[var(--brand-soft-border)]",
    hoverBorder: "hover:border-[var(--brand-highlight)]",
    valueText: "text-[var(--brand-deep)]",
    labelText: "text-[var(--brand)]",
    iconBg: "bg-[var(--brand-soft)]",
    iconText: "text-[var(--brand)]",
  },
  sky: {
    cardBorder: "border-[var(--secondary-border)]",
    hoverBorder: "hover:border-[var(--secondary)]",
    valueText: "text-[var(--secondary-ink)]",
    labelText: "text-[var(--secondary-ink)]",
    iconBg: "bg-[var(--secondary-soft)]",
    iconText: "text-[var(--secondary-ink)]",
  },
  amber: {
    cardBorder: "border-[var(--accent-border)]",
    hoverBorder: "hover:border-[var(--accent)]",
    valueText: "text-[var(--accent-badge-fg)]",
    labelText: "text-[var(--accent-ink)]",
    iconBg: "bg-[var(--accent-soft)]",
    iconText: "text-[var(--accent-badge-fg)]",
  },
  teal: {
    cardBorder: "border-[var(--success-border)]",
    hoverBorder: "hover:border-[var(--success)]",
    valueText: "text-[var(--tile-sage-fg)]",
    labelText: "text-[var(--success)]",
    iconBg: "bg-[var(--tile-sage-bg)]",
    iconText: "text-[var(--tile-sage-fg)]",
  },
  violet: {
    cardBorder: "border-[var(--brand-soft-border)]",
    hoverBorder: "hover:border-[var(--tile-sky-fg)]",
    valueText: "text-[var(--tile-sky-fg)]",
    labelText: "text-[var(--tile-sky-fg)]",
    iconBg: "bg-[var(--tile-sky-bg)]",
    iconText: "text-[var(--tile-sky-fg)]",
  },
  rose: {
    cardBorder: "border-[var(--danger-border)]",
    hoverBorder: "hover:border-[var(--danger)]",
    valueText: "text-[var(--danger-fg-hover)]",
    labelText: "text-[var(--danger)]",
    iconBg: "bg-[var(--danger-soft)]",
    iconText: "text-[var(--danger)]",
  },
};

function mapToneToAccent(
  tone?: "default" | "positive" | "amber",
  accent?: StatAccent
): StatAccent {
  if (accent) return accent;
  if (tone === "amber") return "amber";
  if (tone === "positive") return "teal";
  return "emerald";
}

export function AnalyticsSectionHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 sm:flex-row sm:items-end",
        className
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-4 w-1 shrink-0 rounded-full bg-[var(--secondary)]"
          />
          <h2 className="text-base font-semibold tracking-tight text-[var(--text)]">
            {title}
          </h2>
        </div>
        {subtitle && (
          <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/**
 * Modern ProLink KPI card matching the visual hierarchy, soft colored borders,
 * circular icon badge, elevation, and hover micro-interaction of StatCard.
 */
export function AnalyticsKpiCard({
  label,
  value,
  subtitle,
  icon,
  accent,
  tone,
  badge,
  delta,
  href,
  className,
}: {
  label: string;
  value: ReactNode;
  subtitle?: string;
  icon: ReactNode;
  accent?: StatAccent;
  tone?: "default" | "positive" | "amber";
  badge?: ReactNode;
  delta?: {
    text: string;
    direction: "up" | "down" | "neutral";
  };
  href?: string;
  className?: string;
}) {
  const resolvedAccent = mapToneToAccent(tone, accent);
  const theme = KPI_ACCENT_STYLES[resolvedAccent];

  const inner = (
    <div className="relative flex h-full items-start justify-between gap-3 p-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <div
            className={cn(
              "text-[26px] sm:text-[28px] leading-tight font-bold tracking-tight tabular-nums",
              theme.valueText
            )}
          >
            {value}
          </div>
          {delta && (
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
                delta.direction === "up"
                  ? "bg-[var(--success-soft)] text-[var(--success)]"
                  : delta.direction === "down"
                    ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
              )}
            >
              {delta.text}
            </span>
          )}
          {badge}
        </div>

        <p className={cn("mt-1.5 text-sm font-semibold", theme.labelText)}>
          {label}
        </p>

        {subtitle && (
          <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
            {subtitle}
          </p>
        )}
      </div>

      <span
        aria-hidden="true"
        className={cn(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-200",
          theme.iconBg,
          theme.iconText
        )}
      >
        {icon}
      </span>
    </div>
  );

  const cardClasses = cn(
    "group relative block min-w-0 overflow-hidden rounded-[var(--radius-surface)] border bg-[var(--surface)] shadow-[0_6px_20px_-8px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[var(--shadow-card-hover)]",
    theme.cardBorder,
    theme.hoverBorder,
    href &&
      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
    className
  );

  if (href) {
    return (
      <Link href={href} className={cardClasses}>
        {inner}
      </Link>
    );
  }

  return <div className={cardClasses}>{inner}</div>;
}

/**
 * Modern chart container matching ProLink's Card + CardHeader architecture.
 */
export function AnalyticsChartCard({
  title,
  subtitle,
  headerRight,
  footer,
  eager = false,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  footer?: ReactNode;
  eager?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex h-full min-w-0 flex-col rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 shadow-[0_6px_22px_-10px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-shadow duration-200 hover:shadow-[0_12px_28px_-10px_color-mix(in_srgb,_var(--brand)_12%,_transparent)]",
        className
      )}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-4 w-1 shrink-0 rounded-full bg-[var(--brand)]"
            />
            <h3 className="text-base font-semibold text-[var(--text)]">
              {title}
            </h3>
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
              {subtitle}
            </p>
          )}
        </div>
        {headerRight && <div className="shrink-0">{headerRight}</div>}
      </div>
      <div className="min-w-0 w-full flex-1">
        {eager ? (
          children
        ) : (
          <DeferUntilVisible
            rootMargin="240px 0px"
            idleFallbackMs={2600}
            minHeight={220}
            fallback={
              <div
                aria-hidden="true"
                className="h-[220px] animate-pulse rounded-[var(--radius-control)] bg-[var(--surface-muted)] motion-reduce:animate-none"
              />
            }
          >
            {children}
          </DeferUntilVisible>
        )}
      </div>
      {footer && (
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          {footer}
        </div>
      )}
    </section>
  );
}

/**
 * Pill segmented control aligned with ProLink's SegmentedControl tokens.
 */
export function AnalyticsSegmentedFilter<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] p-0.5",
        className
      )}
    >
      {options.map((option) => {
        const active = value === option.key;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={cn(
              "min-h-[30px] rounded-full px-3 text-xs whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
              active
                ? "bg-[var(--surface)] font-semibold text-[var(--primary)] shadow-xs"
                : "font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function AnalyticsChartFrame({
  height = 280,
  children,
}: {
  height?: number;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setMounted(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  if (!mounted) {
    return (
      <div
        aria-hidden="true"
        style={{ height }}
        className="w-full animate-pulse rounded-[var(--radius-control)] bg-[var(--surface-muted)]"
      />
    );
  }

  return (
    <div style={{ height }} className="w-full min-w-0">
      <ResponsiveContainer width="100%" height={height}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

export function AnalyticsEmptyChart({
  title,
  description,
  icon,
  height = 260,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  height?: number;
}) {
  return (
    <div
      style={{ minHeight: height }}
      className="flex flex-col items-center justify-center rounded-[var(--radius-control)] border border-dashed border-[var(--border)] bg-[var(--bg)]/60 px-6 py-8 text-center"
    >
      <div
        aria-hidden="true"
        className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]"
      >
        {icon ?? <BarChart3 className="h-5 w-5" />}
      </div>
      <p className="text-sm font-semibold text-[var(--text)]">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-[var(--text-muted)]">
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
  payload?: Record<string, unknown>;
}

export function AnalyticsTooltip({
  active,
  payload,
  label,
  valueFormatter,
  labelFormatter,
}: {
  active?: boolean;
  payload?: readonly TooltipPayloadItem[];
  label?: string | number;
  valueFormatter?: (
    value: number,
    dataKey: string,
    item: TooltipPayloadItem
  ) => string;
  labelFormatter?: (label: string | number) => string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const formattedLabel =
    label !== undefined && label !== ""
      ? labelFormatter
        ? labelFormatter(label)
        : String(label)
      : null;

  return (
    <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs shadow-[var(--shadow-popover)]">
      {formattedLabel && (
        <p className="mb-1.5 font-semibold text-[var(--text)]">
          {formattedLabel}
        </p>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const numericVal = Number(entry.value ?? 0);
          const key = String(entry.dataKey ?? entry.name ?? idx);
          const formatted = valueFormatter
            ? valueFormatter(numericVal, key, entry)
            : numericVal.toLocaleString("en-PK");

          return (
            <div
              key={`${key}-${idx}`}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: entry.color ?? ANALYTICS_COLORS.primary,
                  }}
                />
                <span>{String(entry.name ?? key)}</span>
              </span>
              <span className="font-semibold tabular-nums text-[var(--text)]">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function AnalyticsLegend({
  items,
  className,
}: {
  items: { label: string; color: string; shape?: "circle" | "square" }[];
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]",
        className
      )}
    >
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={cn(
              "h-2.5 w-2.5 shrink-0",
              item.shape === "square" ? "rounded-[3px]" : "rounded-full"
            )}
            style={{ backgroundColor: item.color }}
          />
          <span>{item.label}</span>
        </span>
      ))}
    </div>
  );
}

export interface InteractiveDonutSlice {
  id: string;
  name: string;
  value: number;
  color: string;
  centerValue: string;
  centerSublabel?: string;
  listValue: ReactNode;
  hideFromPie?: boolean;
}

export function InteractiveDonutChart({
  slices,
  defaultCenterValue,
  defaultCenterLabel,
  height = 235,
  innerRadius = 62,
  outerRadius = 88,
  listLayout = "stack",
  maxListItems,
  summaryRow,
  footerExtra,
}: {
  slices: InteractiveDonutSlice[];
  defaultCenterValue: string;
  defaultCenterLabel: string;
  height?: number;
  innerRadius?: number;
  outerRadius?: number;
  listLayout?: "stack" | "grid";
  maxListItems?: number;
  summaryRow?: ReactNode;
  footerExtra?: ReactNode;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const pieSlices = slices.filter((s) => !s.hideFromPie && s.value > 0);
  const visibleListSlices =
    typeof maxListItems === "number" ? slices.slice(0, maxListItems) : slices;
  const activeSlice =
    activeId !== null ? slices.find((s) => s.id === activeId) ?? null : null;

  const renderSectorShape = (props: PieSectorShapeProps) => {
    const slice = pieSlices[props.index];
    const isExpanded = Boolean(slice && activeId === slice.id);
    const hasAnyActive = activeId !== null;
    const baseOuter = Number(props.outerRadius ?? outerRadius);
    const baseInner = Number(props.innerRadius ?? innerRadius);

    return (
      <Sector
        cx={props.cx}
        cy={props.cy}
        innerRadius={isExpanded ? Math.max(0, baseInner - 1) : baseInner}
        outerRadius={isExpanded ? baseOuter + 8 : baseOuter}
        startAngle={props.startAngle}
        endAngle={props.endAngle}
        fill={props.fill}
        cornerRadius={isExpanded ? 6 : 4}
        style={{
          cursor: "pointer",
          opacity: !hasAnyActive || isExpanded ? 1 : 0.58,
          transition:
            "all 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease",
          filter: isExpanded
            ? "drop-shadow(0 6px 12px rgba(14, 27, 61, 0.16))"
            : "none",
        }}
      />
    );
  };

  return (
    <div className="space-y-4">
      <div
        className="relative"
        onMouseLeave={() => setActiveId(null)}
      >
        <AnalyticsChartFrame height={height}>
          <PieChart>
            <Pie
              data={pieSlices}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={innerRadius}
              outerRadius={outerRadius}
              paddingAngle={pieSlices.length > 1 ? 3 : 0}
              strokeWidth={0}
              shape={renderSectorShape}
              onMouseEnter={(_, index) => {
                const slice = pieSlices[index];
                if (slice) setActiveId(slice.id);
              }}
              onMouseLeave={() => setActiveId(null)}
            >
              {pieSlices.map((slice) => (
                <Cell key={slice.id} fill={slice.color} />
              ))}
            </Pie>
          </PieChart>
        </AnalyticsChartFrame>

        {/* Centered dynamic readout (no floating white tooltip box) */}
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center"
        >
          {activeSlice ? (
            <div className="flex max-w-[116px] flex-col items-center justify-center transition-all duration-150">
              <span
                className="mb-1 inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: activeSlice.color }}
                aria-hidden="true"
              />
              <span className="max-w-full truncate text-base font-bold tracking-tight tabular-nums text-[var(--text)] sm:text-lg">
                {activeSlice.centerValue}
              </span>
              <span className="mt-0.5 max-w-full truncate text-[11px] font-semibold text-[var(--text)]">
                {activeSlice.name}
              </span>
              {activeSlice.centerSublabel && (
                <span className="max-w-full truncate text-[10px] font-medium tabular-nums text-[var(--text-muted)]">
                  {activeSlice.centerSublabel}
                </span>
              )}
            </div>
          ) : (
            <div className="flex max-w-[116px] flex-col items-center justify-center transition-all duration-150">
              <span className="max-w-full truncate text-xl font-bold tracking-tight tabular-nums text-[var(--text)]">
                {defaultCenterValue}
              </span>
              <span className="mt-0.5 max-w-full truncate text-[11px] font-medium text-[var(--text-muted)]">
                {defaultCenterLabel}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Distribution cards with bidirectional hover sync */}
      <div className="space-y-2 border-t border-[var(--border)] pt-3">
        {summaryRow}
        <div
          className={cn(
            listLayout === "grid"
              ? "grid grid-cols-2 gap-2"
              : "space-y-1.5"
          )}
        >
          {visibleListSlices.map((slice) => {
            const isActive = activeId === slice.id;
            const isInteractive = !slice.hideFromPie && slice.value > 0;
            return (
              <div
                key={slice.id}
                onMouseEnter={() => {
                  if (isInteractive) setActiveId(slice.id);
                }}
                onMouseLeave={() => {
                  if (activeId === slice.id) setActiveId(null);
                }}
                className={cn(
                  "flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border px-3 py-2 text-xs transition-all duration-150",
                  isInteractive && "cursor-pointer",
                  isActive
                    ? "border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/70 shadow-xs"
                    : "border-transparent bg-[var(--surface-muted)]/60 hover:bg-[var(--surface-muted)]"
                )}
              >
                <span className="flex min-w-0 items-center gap-2 text-[var(--text)]">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-2.5 w-2.5 shrink-0 rounded-full transition-transform duration-150",
                      isActive && "scale-125"
                    )}
                    style={{ backgroundColor: slice.color }}
                  />
                  <span
                    className={cn(
                      "break-words leading-snug",
                      isActive ? "font-semibold text-[var(--ink)]" : "font-medium"
                    )}
                  >
                    {slice.name}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-[var(--text)]">
                  {slice.listValue}
                </span>
              </div>
            );
          })}
        </div>
        {footerExtra}
      </div>
    </div>
  );
}
