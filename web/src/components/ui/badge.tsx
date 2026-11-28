import { cn } from "@/components/ui/cn";

export function CountBadge({
  count,
  label,
  className,
}: {
  count: number;
  label?: string;
  className?: string;
}) {
  if (count <= 0) return null;

  return (
    <span
      aria-label={label}
      className={cn(
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--primary)] px-1 text-[11px] font-semibold tabular-nums leading-none text-[var(--on-primary)]",
        className
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
