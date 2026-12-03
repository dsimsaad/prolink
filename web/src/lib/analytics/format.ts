/**
 * Server- and client-safe analytics color tokens and numeric formatters.
 * Grounded in ProLink's portal design tokens (`web/src/app/globals.css`).
 */

export const ANALYTICS_COLORS = {
  primary: "#0F6B3E", // --primary / --forest
  teal: "#0D9488", // --secondary
  positive: "#0F6E5C", // --success
  leaf: "#2FAE60", // --leaf
  sky: "#2563A6", // --info
  amber: "#D97706", // --accent
  violet: "#6D28D9", // violet accent
  rose: "#BE123C", // rose/danger
  neutral: "#64748B", // slate neutral
  grid: "#E1E6DE", // --border-dash
  axis: "#55655B", // --text-muted
  hoverFill: "#EEF2EC", // --surface-muted
} as const;

export const CHART_SERIES_COLORS = [
  "#0F6B3E",
  "#0D9488",
  "#2563A6",
  "#D97706",
  "#6D28D9",
  "#BE123C",
  "#2FAE60",
  "#475569",
  "#0369A1",
  "#B45309",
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
