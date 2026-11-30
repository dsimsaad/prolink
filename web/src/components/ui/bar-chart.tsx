"use client";

import { useId, useState } from "react";
import { cn } from "@/components/ui/cn";

export interface BarChartPoint {
  label: string;
  fullLabel?: string;
  value: number;
}

const HORIZONTAL_GRADIENTS = [
  "from-[#0F6B3E] to-[#10B981]",
  "from-[#0D9488] to-[#2DD4BF]",
  "from-[#0284C7] to-[#38BDF8]",
  "from-[#D97706] to-[#F59E0B]",
  "from-[#7C3AED] to-[#A78BFA]",
];

export function BarChart({
  data,
  ariaLabel,
  valueLabel = "Count",
  height = 200,
  className,
}: {
  data: BarChartPoint[];
  ariaLabel: string;
  valueLabel?: string;
  height?: number;
  className?: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const uid = useId().replace(/:/g, "");
  const gradId = `${uid}-barGrad`;
  const activeGradId = `${uid}-barGradActive`;

  if (data.length === 0) {
    return null;
  }

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const topTick = Math.ceil(maxVal);
  const midTick = Math.round(topTick / 2);

  const svgWidth = 560;
  const svgHeight = height;
  const padLeft = 34;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 26;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const slotW = plotW / data.length;
  const barW = Math.min(28, Math.max(6, slotW * 0.62));

  const labelStep = data.length > 16 ? 5 : data.length > 10 ? 2 : 1;
  const activePoint = activeIndex !== null ? data[activeIndex] : null;

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex min-h-[20px] items-center justify-between text-xs text-[var(--text-muted)]">
        <span>{ariaLabel}</span>
        {activePoint ? (
          <span className="font-medium tabular-nums text-[var(--text)]">
            {activePoint.fullLabel ?? activePoint.label}:{" "}
            <strong className="font-semibold text-[var(--primary)]">
              {activePoint.value}
            </strong>{" "}
            {valueLabel.toLowerCase()}
          </span>
        ) : (
          <span>Hover or focus a bar to inspect</span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label={ariaLabel}
        className="w-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#0F6B3E" />
          </linearGradient>
          <linearGradient id={activeGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
        </defs>

        {[0, midTick, topTick].map((tick) => {
          const ratio = topTick > 0 ? tick / topTick : 0;
          const y = padTop + plotH - ratio * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="var(--text-muted)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {data.map((point, idx) => {
          const ratio = topTick > 0 ? point.value / topTick : 0;
          const barH = point.value > 0 ? Math.max(4, ratio * plotH) : 2;
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + plotH - barH;
          const isActive = activeIndex === idx;
          const showXLabel = idx % labelStep === 0 || idx === data.length - 1;

          // Rounded 4px top corners, square bottom corners
          const r = point.value > 0 && barH >= 6 ? 4 : 0;
          const pathD =
            r > 0
              ? `M${x},${y + barH} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + barW - r},${y} Q${x + barW},${y} ${x + barW},${y + r} L${x + barW},${y + barH} Z`
              : `M${x},${y} H${x + barW} V${y + barH} H${x} Z`;

          return (
            <g
              key={`${point.label}-${idx}`}
              tabIndex={0}
              role="button"
              aria-label={`${point.fullLabel ?? point.label}: ${point.value} ${valueLabel}`}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex((prev) => (prev === idx ? null : prev))}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex((prev) => (prev === idx ? null : prev))}
              className="cursor-pointer focus:outline-none"
            >
              <rect
                x={padLeft + idx * slotW}
                y={padTop}
                width={slotW}
                height={plotH}
                fill="transparent"
              />
              <path
                d={pathD}
                fill={
                  point.value > 0
                    ? isActive
                      ? `url(#${activeGradId})`
                      : `url(#${gradId})`
                    : "var(--border)"
                }
                style={{ transition: "fill 200ms ease, opacity 200ms ease" }}
              />
              {showXLabel && (
                <text
                  x={padLeft + idx * slotW + slotW / 2}
                  y={svgHeight - 6}
                  textAnchor="middle"
                  fontSize="10"
                  fill={isActive ? "var(--text)" : "var(--text-muted)"}
                  fontWeight={isActive ? "600" : "400"}
                >
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <details className="text-xs text-[var(--text-muted)]">
        <summary className="cursor-pointer select-none font-medium text-[var(--primary)] hover:underline">
          View data
        </summary>
        <div className="mt-2 overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Period
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {valueLabel}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {data.map((point, idx) => (
                <tr key={`${point.label}-row-${idx}`}>
                  <td className="px-3 py-1.5 text-[var(--text)]">
                    {point.fullLabel ?? point.label}
                  </td>
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums text-[var(--text)]">
                    {point.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export function HorizontalBarChart({
  items,
  unitLabel = "",
  className,
}: {
  items: { id: string | number; label: string; value: number }[];
  unitLabel?: string;
  className?: string;
}) {
  const maxVal = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className={cn("space-y-3", className)}>
      {items.map((item, idx) => {
        const pct = item.value > 0 ? Math.max(4, Math.round((item.value / maxVal) * 100)) : 0;
        const barGradient = HORIZONTAL_GRADIENTS[idx % HORIZONTAL_GRADIENTS.length];
        return (
          <div key={item.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium text-[var(--text)]">{item.label}</span>
              <span className="tabular-nums font-medium text-[var(--text-muted)]">
                {item.value}
                {unitLabel ? ` ${unitLabel}` : ""}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
              <div
                className={cn(
                  "prolink-bar-grow h-full rounded-full bg-gradient-to-r transition-all duration-500 ease-out",
                  barGradient
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
