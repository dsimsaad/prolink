"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cpu, MapPin, ShieldAlert } from "lucide-react";
import { cn } from "@/components/ui/cn";

const INSIGHT_TABS = [
  { key: "model", label: "Model", href: "/admin/insights/model", Icon: Cpu },
  {
    key: "anomalies",
    label: "Anomalies",
    href: "/admin/insights/anomalies",
    Icon: ShieldAlert,
  },
  {
    key: "segments",
    label: "Segments",
    href: "/admin/insights/segments",
    Icon: MapPin,
  },
] as const;

export function InsightsTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Insights sections"
      className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border)]"
    >
      {INSIGHT_TABS.map(({ key, label, href, Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative inline-flex min-h-[44px] sm:min-h-[42px] shrink-0 items-center gap-2 border-b-2 px-4 py-2 text-sm whitespace-nowrap transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--secondary)]",
              active
                ? "border-[var(--secondary)] font-semibold text-[var(--primary)]"
                : "border-transparent font-medium text-[var(--text-muted)] hover:border-[var(--secondary)]/45 hover:text-[var(--text)]"
            )}
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0 transition-colors",
                active ? "text-[var(--primary)]" : "text-[var(--text-muted)]"
              )}
              aria-hidden="true"
            />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
