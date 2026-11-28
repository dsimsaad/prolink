"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Briefcase } from "lucide-react";
import {
  formatBudgetRange,
  formatKarachiDate,
  formatPkr,
} from "@/lib/customer/format";
import type { ProfessionalAssignedJobRow } from "@/lib/pro/types";
import { ButtonLink } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";

type JobTabKey = "active" | "completed" | "closed";

const PAGE_SIZE = 20;

export function ProJobsClient({
  initialJobs,
  initialTab = "active",
}: {
  initialJobs: ProfessionalAssignedJobRow[];
  initialTab?: JobTabKey;
}) {
  const [activeTab, setActiveTab] = useState<JobTabKey>(initialTab);
  const [page, setPage] = useState(1);

  const activeJobs = useMemo(
    () =>
      initialJobs.filter(
        (j) => j.status === "Assigned" || j.status === "In progress"
      ),
    [initialJobs]
  );
  const completedJobs = useMemo(
    () => initialJobs.filter((j) => j.status === "Completed"),
    [initialJobs]
  );
  const closedJobs = useMemo(
    () =>
      initialJobs.filter((j) =>
        ["Cancelled", "Expired", "Disputed"].includes(j.status)
      ),
    [initialJobs]
  );

  const tabItems = [
    { key: "active" as JobTabKey, label: "Active", count: activeJobs.length },
    {
      key: "completed" as JobTabKey,
      label: "Completed",
      count: completedJobs.length,
    },
    { key: "closed" as JobTabKey, label: "Closed", count: closedJobs.length },
  ];

  const visibleJobs =
    activeTab === "active"
      ? activeJobs
      : activeTab === "completed"
        ? completedJobs
        : closedJobs;

  const totalPages = Math.max(1, Math.ceil(visibleJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = visibleJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const columns: DataTableColumn<ProfessionalAssignedJobRow>[] = [
    {
      key: "title",
      header: "Job",
      sortable: true,
      sortValue: (j) => j.title,
      render: (job) => (
        <div className="min-w-0 max-w-md space-y-0.5">
          <Link
            href={`/pro/jobs/${job.id}`}
            className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
          >
            {job.title}
          </Link>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {job.category_name} · {job.area_name}
            {job.status === "In progress" && job.professional_marked_done_at
              ? " · Waiting for customer to confirm"
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (job) => (
        <span className="text-[var(--text)]">{job.customer_name}</span>
      ),
    },
    {
      key: "quote",
      header: "Agreed quote",
      align: "right",
      render: (job) => (
        <span className="whitespace-nowrap font-medium tabular-nums text-[var(--text)]">
          {job.agreed_price !== null
            ? formatPkr(job.agreed_price)
            : formatBudgetRange(job.budget_min, job.budget_max)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (job) => <StatusChip status={job.status} />,
    },
    {
      key: "updated",
      header: "Updated",
      sortable: true,
      sortValue: (j) => j.updated_at,
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
          {formatKarachiDate(job.updated_at)}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (job) => (
        <ButtonLink href={`/pro/jobs/${job.id}`} variant="secondary" size="sm">
          Open job
        </ButtonLink>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Tabs
        items={tabItems}
        value={activeTab}
        ariaLabel="Filter assigned jobs by status"
        onChange={(next) => {
          setActiveTab(next);
          setPage(1);
        }}
      />

      <DataTable
        columns={columns}
        rows={pageItems}
        getRowKey={(j) => j.id}
        emptyState={{
          icon: <Briefcase className="h-6 w-6" />,
          title: `No ${activeTab} jobs`,
          description:
            activeTab === "active"
              ? "When a customer accepts your offer, the assigned job appears here."
              : "Jobs in this status will appear here.",
          action:
            activeTab === "active" ? (
              <ButtonLink href="/pro/opportunities">
                Browse opportunities
              </ButtonLink>
            ) : undefined,
        }}
        renderMobileCard={(job) => (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={job.status} />
              {job.status === "In progress" && job.professional_marked_done_at && (
                <span className="text-xs text-[var(--text-muted)]">
                  Waiting for customer
                </span>
              )}
            </div>

            <div>
              <Link
                href={`/pro/jobs/${job.id}`}
                className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
              >
                {job.title}
              </Link>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {job.customer_name} · {job.category_name} · {job.area_name}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold tabular-nums text-[var(--text)]">
                {job.agreed_price !== null
                  ? formatPkr(job.agreed_price)
                  : formatBudgetRange(job.budget_min, job.budget_max)}
              </span>
              <ButtonLink
                href={`/pro/jobs/${job.id}`}
                variant="secondary"
                size="sm"
              >
                Open job
              </ButtonLink>
            </div>
          </div>
        )}
        pagination={{
          page: safePage,
          pageSize: PAGE_SIZE,
          totalCount: visibleJobs.length,
          onPageChange: setPage,
          itemLabel: "jobs",
        }}
      />
    </div>
  );
}
