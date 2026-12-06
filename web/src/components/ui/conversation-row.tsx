import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { ButtonLink } from "@/components/ui/button";

export function ConversationRow({
  href,
  title,
  status,
  counterpartLabel,
  counterpartName,
  meta,
}: {
  href: string;
  title: string;
  status: string;
  counterpartLabel: string;
  counterpartName: string;
  meta?: string;
}) {
  return (
    <li className="-mx-3 flex flex-col justify-between gap-3 rounded-[var(--radius-surface)] px-3 py-3.5 transition-colors duration-150 hover:bg-[var(--surface-tint)] sm:flex-row sm:items-center">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={href}
            className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
          >
            {title}
          </Link>
          <StatusChip status={status} />
        </div>
        <p className="text-[13px] text-[var(--text-muted)]">
          {counterpartLabel}:{" "}
          <strong className="font-medium text-[var(--text)]">
            {counterpartName}
          </strong>
          {meta ? ` · ${meta}` : ""}
        </p>
      </div>

      <ButtonLink
        href={href}
        variant="secondary"
        size="sm"
        icon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
      >
        Open job and contact
      </ButtonLink>
    </li>
  );
}
