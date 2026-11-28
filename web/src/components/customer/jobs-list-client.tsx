"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Edit3, FolderOpen, Plus, Search, Trash2, XCircle } from "lucide-react";
import { cancelCustomerJob, deleteCustomerJob } from "@/lib/api/customer";
import {
  formatBudgetRange,
  formatKarachiDate,
} from "@/lib/customer/format";
import type { CustomerJobRow } from "@/lib/customer/types";
import { Button, ButtonLink } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Textarea } from "@/components/ui/form-controls";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type CustomerJobTabFilter =
  | "all"
  | "open"
  | "offers"
  | "in_progress"
  | "completed"
  | "closed";

const PAGE_SIZE = 20;

const TABS: { key: CustomerJobTabFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "offers", label: "Offers received" },
  { key: "in_progress", label: "In progress" },
  { key: "completed", label: "Completed" },
  { key: "closed", label: "Closed" },
];

function matchesTab(job: CustomerJobRow, tab: CustomerJobTabFilter): boolean {
  switch (tab) {
    case "all":
      return true;
    case "open":
      return job.status === "Draft" || job.status === "Open";
    case "offers":
      return (
        job.status === "Offers received" ||
        (job.status === "Open" && job.offer_count > 0)
      );
    case "in_progress":
      return job.status === "Assigned" || job.status === "In progress";
    case "completed":
      return job.status === "Completed";
    case "closed":
      return (
        job.status === "Cancelled" ||
        job.status === "Expired" ||
        job.status === "Disputed"
      );
  }
}

export function JobsListClient({
  jobs,
  initialTab = "all",
}: {
  jobs: CustomerJobRow[];
  initialTab?: CustomerJobTabFilter;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<CustomerJobTabFilter>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<CustomerJobRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CustomerJobRow | null>(null);
  const [busyAction, setBusyAction] = useState<"cancel" | "delete" | null>(null);

  const tabItems = useMemo(
    () =>
      TABS.map((t) => ({
        key: t.key,
        label: t.label,
        count: jobs.filter((j) => matchesTab(j, t.key)).length,
      })),
    [jobs]
  );

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (!matchesTab(job, activeTab)) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.category_name.toLowerCase().includes(q) ||
        job.area_name.toLowerCase().includes(q)
      );
    });
  }, [jobs, activeTab, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const hasActiveFilters = activeTab !== "all" || searchQuery.trim().length > 0;

  function clearFilters() {
    setActiveTab("all");
    setSearchQuery("");
    setPage(1);
  }

  const columns: DataTableColumn<CustomerJobRow>[] = [
    {
      key: "title",
      header: "Job",
      sortable: true,
      sortValue: (j) => j.title,
      render: (job) => {
        const href =
          job.status === "Draft"
            ? `/dashboard/jobs/${job.id}/edit`
            : `/dashboard/jobs/${job.id}`;
        return (
          <div className="min-w-0 max-w-md space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={href}
                className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
              >
                {job.title}
              </Link>
              {job.urgency === "urgent" && <UrgentMarker />}
              {job.target_professional_id && (
                <StatusChip status="direct" label="Direct request" />
              )}
            </div>
            <p className="truncate text-xs text-[var(--text-muted)]">
              {job.category_name} · {job.area_name}
              {job.target_professional_name
                ? ` · Sent to ${job.target_professional_name}`
                : ""}
            </p>
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      sortValue: (j) => j.status,
      render: (job) => <StatusChip status={job.status} />,
    },
    {
      key: "offers",
      header: "Offers",
      align: "right",
      sortable: true,
      sortValue: (j) => j.offer_count,
      render: (job) => (
        <span className="tabular-nums text-[var(--text)]">
          {job.offer_count}
          {job.pending_offer_count > 0 ? (
            <span className="text-xs text-[var(--text-muted)]">
              {" "}
              ({job.pending_offer_count} pending)
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "budget",
      header: "Budget",
      align: "right",
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text)]">
          {formatBudgetRange(job.budget_min, job.budget_max)}
        </span>
      ),
    },
    {
      key: "created",
      header: "Posted",
      sortable: true,
      sortValue: (j) => j.created_at,
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
          {formatKarachiDate(job.created_at)}
        </span>
      ),
    },
  ];

  function rowActions(job: CustomerJobRow): MenuItem[] {
    const canEdit =
      job.status === "Draft" ||
      job.status === "Open" ||
      job.status === "Offers received";
    const canCancel =
      job.status === "Draft" ||
      job.status === "Open" ||
      job.status === "Offers received" ||
      job.status === "Assigned";
    const canDelete =
      job.status === "Draft" ||
      job.status === "Open" ||
      job.status === "Offers received" ||
      job.status === "Cancelled" ||
      job.status === "Expired";

    const items: MenuItem[] = [];
    if (canEdit) {
      items.push({
        key: "edit",
        label: "Edit",
        icon: <Edit3 className="h-4 w-4" />,
        href: `/dashboard/jobs/${job.id}/edit`,
      });
    }
    if (canCancel) {
      items.push({
        key: "cancel",
        label: "Cancel",
        icon: <XCircle className="h-4 w-4" />,
        tone: "destructive",
        onClick: () => {
          setCancelReason("");
          setCancelTarget(job);
        },
      });
    }
    if (canDelete) {
      items.push({
        key: "delete",
        label: "Delete",
        icon: <Trash2 className="h-4 w-4" />,
        tone: "destructive",
        dividerBefore: items.length > 0,
        onClick: () => setDeleteTarget(job),
      });
    }
    if (items.length === 0) {
      items.push({
        key: "view",
        label: "View details",
        href: `/dashboard/jobs/${job.id}`,
      });
    }
    return items;
  }

  async function handleConfirmCancel() {
    if (!cancelTarget) return;
    setBusyAction("cancel");
    try {
      await cancelCustomerJob(cancelTarget.id, cancelReason.trim() || undefined);
      setCancelTarget(null);
      setCancelReason("");
      toast({ title: "Job cancelled", tone: "success" });
      router.refresh();
    } catch (err) {
      toast({
        title: "Could not cancel job",
        description:
          err instanceof Error ? err.message : "Please try again.",
        tone: "error",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusyAction("delete");
    try {
      await deleteCustomerJob(deleteTarget.id);
      setDeleteTarget(null);
      toast({ title: "Job deleted", tone: "success" });
      router.refresh();
    } catch (err) {
      toast({
        title: "Could not delete job",
        description:
          err instanceof Error ? err.message : "Please try again.",
        tone: "error",
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-4">
      <Tabs
        items={tabItems}
        value={activeTab}
        ariaLabel="Filter jobs by status"
        onChange={(next) => {
          setActiveTab(next);
          setPage(1);
        }}
      />

      <DataTable
        columns={columns}
        rows={pageItems}
        getRowKey={(job) => job.id}
        rowActions={rowActions}
        onRowClick={(job) => router.push(`/dashboard/jobs/${job.id}`)}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
        emptyState={{
          icon: <FolderOpen className="h-6 w-6" />,
          title: "No jobs yet",
          description:
            "Create a job request to receive quotes from local professionals in Lahore.",
          action: (
            <ButtonLink
              href="/dashboard/jobs/new"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
            >
              Post a job
            </ButtonLink>
          ),
        }}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <label htmlFor="jobs-title-search" className="sr-only">
                Search jobs
              </label>
              <Input
                id="jobs-title-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search by title, category, or area..."
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-3 text-[13px] tabular-nums text-[var(--text-muted)]">
              <span>
                {filteredJobs.length}{" "}
                {filteredJobs.length === 1 ? "job" : "jobs"}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="font-medium text-[var(--primary)] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          </div>
        }
        renderMobileCard={(job) => {
          const href =
            job.status === "Draft"
              ? `/dashboard/jobs/${job.id}/edit`
              : `/dashboard/jobs/${job.id}`;
          return (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip status={job.status} />
                {job.urgency === "urgent" && <UrgentMarker />}
              </div>
              <div>
                <Link
                  href={href}
                  className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
                >
                  {job.title}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {job.category_name} · {job.area_name}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <span className="tabular-nums font-medium text-[var(--text)]">
                  {formatBudgetRange(job.budget_min, job.budget_max)}
                </span>
                <span className="tabular-nums">
                  {job.offer_count} {job.offer_count === 1 ? "offer" : "offers"} ·{" "}
                  {formatKarachiDate(job.created_at)}
                </span>
              </div>
            </div>
          );
        }}
        pagination={{
          page: safePage,
          pageSize: PAGE_SIZE,
          totalCount: filteredJobs.length,
          onPageChange: setPage,
          itemLabel: "jobs",
        }}
      />

      <Dialog
        open={cancelTarget !== null}
        title="Cancel this job"
        description="Pending offers will be declined and any assigned professional will be notified."
        onClose={() => setCancelTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCancelTarget(null)}
            >
              Keep job
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "cancel"}
              disabled={busyAction !== null}
              onClick={() => void handleConfirmCancel()}
            >
              {busyAction === "cancel" ? "Cancelling..." : "Cancel job"}
            </Button>
          </>
        }
      >
        <FormField label="Reason for cancellation (optional)">
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={500}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Issue resolved or scheduling changed"
            />
          )}
        </FormField>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        title="Delete this job"
        description="This permanently removes the job and any pending offers."
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
            >
              Keep job
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "delete"}
              disabled={busyAction !== null}
              onClick={() => void handleConfirmDelete()}
            >
              {busyAction === "delete" ? "Deleting..." : "Delete job"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-muted)]">
          Are you sure you want to delete{" "}
          <strong>{deleteTarget?.title}</strong>?
        </p>
      </Dialog>
    </div>
  );
}
