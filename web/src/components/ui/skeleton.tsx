import { cn } from "@/components/ui/cn";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "dash-skeleton animate-pulse rounded-[var(--radius-control)] bg-[var(--surface-muted)] motion-reduce:animate-none",
        className
      )}
    />
  );
}

export function SkeletonCard() {
  return (
    <div
      aria-hidden="true"
      className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3"
    >
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-7 w-16" />
      <Skeleton className="h-3 w-36" />
    </div>
  );
}

export function SkeletonTableRows({
  rows = 5,
  columns = 5,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div className="divide-y divide-[var(--border)]" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid items-center gap-4 px-4 py-3.5"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, colIdx) => (
            <Skeleton
              key={colIdx}
              className={colIdx === 0 ? "h-4 w-4/5" : "h-4 w-3/5"}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonPage() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading page">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <Skeleton className="h-10 w-32" />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>

      <div className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]">
        <SkeletonTableRows rows={5} columns={4} />
      </div>
    </div>
  );
}

export function SkeletonListPage() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading list">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-9 w-28" />
      </div>

      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-20 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
        <Skeleton className="h-9 w-24 rounded-full" />
      </div>

      <div className="rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]">
        <SkeletonTableRows rows={6} columns={4} />
      </div>
    </div>
  );
}

export function SkeletonChatPage() {
  return (
    <div
      className="grid h-[calc(100vh-11rem)] min-h-[420px] grid-cols-1 overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-[320px_1fr]"
      aria-busy="true"
      aria-label="Loading messages"
    >
      <div className="border-e border-[var(--border)] p-4 space-y-4">
        <Skeleton className="h-9 w-full rounded-full" />
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="hidden lg:flex flex-col justify-between p-5">
        <div className="flex items-center gap-3 border-b border-[var(--border)] pb-4">
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <div className="space-y-4 py-6">
          <Skeleton className="h-12 w-2/3 rounded-2xl" />
          <Skeleton className="ms-auto h-12 w-1/2 rounded-2xl" />
          <Skeleton className="h-12 w-3/5 rounded-2xl" />
        </div>
        <Skeleton className="h-11 w-full rounded-full" />
      </div>
    </div>
  );
}
