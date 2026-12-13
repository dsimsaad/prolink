"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

const INSIGHT_TABS = [
  { key: "model", label: "Model", href: "/admin/insights/model" },
  { key: "anomalies", label: "Anomalies", href: "/admin/insights/anomalies" },
  { key: "segments", label: "Segments", href: "/admin/insights/segments" },
] as const;

export function InsightsTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Insights sections"
      className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
    >
      {INSIGHT_TABS.map((tab) => {
        const active =
          pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative inline-flex min-h-[44px] sm:min-h-[40px] shrink-0 items-center border-b-2 px-4 py-2 text-sm whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
              active
                ? "border-[var(--primary)] font-semibold text-[var(--primary)]"
                : "border-transparent font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
