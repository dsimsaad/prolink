import { cn } from "@/components/ui/cn";

export function Progress({
  value,
  max,
  label,
  className,
}: {
  value: number;
  max: number;
  label: string;
  className?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)));

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between text-[13px]">
        <span className="font-medium text-[var(--text)]">{label}</span>
        <span className="rounded-full bg-[#E6F4EA] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0F6B3E]">
          {value} of {safeMax} ({pct}%)
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
      >
        <div
          className="prolink-bar-grow h-full rounded-full bg-gradient-to-r from-[#0F6B3E] via-[#10B981] to-[#0D9488] transition-all duration-500 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
