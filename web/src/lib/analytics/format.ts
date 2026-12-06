/**
 * Server- and client-safe analytics color tokens and numeric formatters.
 * Grounded in ProLink's portal design tokens (`web/src/app/globals.css`).
 */

export const ANALYTICS_COLORS = {
  primary: "var(--chart-1)",
  teal: "var(--chart-2)",
  positive: "var(--success)",
  highlight: "var(--brand-highlight)",
  sky: "var(--chart-1)",
  amber: "var(--chart-2)",
  violet: "var(--chart-3)",
  rose: "var(--danger)",
  neutral: "var(--chart-3)",
  grid: "var(--border-dash)",
  axis: "var(--text-muted)",
  hoverFill: "var(--surface-muted)",
} as const;

export const CHART_SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
] as const;

export function getSeriesColor(index: number): string {
  return CHART_SERIES_COLORS[
    ((index % CHART_SERIES_COLORS.length) + CHART_SERIES_COLORS.length) %
      CHART_SERIES_COLORS.length
  ];
}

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

export function formatNumberPk(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("en-PK");
}

export function truncateLabel(label: string, maxLen = 16): string {
  if (label.length <= maxLen) return label;
  return `${label.slice(0, maxLen - 1)}…`;
}
