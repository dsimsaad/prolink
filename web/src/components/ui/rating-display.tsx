import { Star } from "lucide-react";
import { cn } from "@/components/ui/cn";

export function RatingDisplay({
  ratingCount,
  avgRating,
  singleRating,
  className,
}: {
  ratingCount?: number;
  avgRating?: number | null;
  singleRating?: number;
  className?: string;
}) {
  if (typeof singleRating === "number") {
    return (
      <span
        className={cn("inline-flex items-center gap-1 text-sm", className)}
        aria-label={`Rated ${singleRating} out of 5 stars`}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            className={cn(
              "h-4 w-4",
              n <= singleRating
                ? "fill-[var(--accent)] text-[var(--accent)]"
                : "text-[var(--border-strong)]"
            )}
            aria-hidden="true"
          />
        ))}
        <span className="ml-1.5 font-semibold tabular-nums text-[var(--text)]">
          {singleRating} / 5
        </span>
      </span>
    );
  }

  if (!ratingCount || ratingCount <= 0 || avgRating === null || avgRating === undefined) {
    return (
      <span className={cn("text-xs font-medium text-[var(--text-muted)]", className)}>
        New
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[var(--text)]",
        className
      )}
    >
      <Star
        className="h-3.5 w-3.5 fill-[var(--accent)] text-[var(--accent)]"
        aria-hidden="true"
      />
      <span className="font-semibold">{avgRating.toFixed(1)}</span>
      <span className="text-[var(--text-muted)]">
        ({ratingCount} {ratingCount === 1 ? "review" : "reviews"})
      </span>
    </span>
  );
}
