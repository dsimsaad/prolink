"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Edit3, FolderOpen, MessageSquare, Plus, Search, Trash2, XCircle } from "lucide-react";
import { cancelCustomerJob, deleteCustomerJob } from "@/lib/api/customer";
import { canChatOnJob } from "@/lib/chat/open-job-chat";
import {
  formatBudgetRange,
  formatKarachiDate,
} from "@/lib/customer/format";
import type { CustomerJobRow } from "@/lib/customer/types";
import { PageHeader } from "@/components/shell/page-header";
import { useCustomerProfileGate } from "@/components/customer/use-customer-profile-gate";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Textarea } from "@/components/ui/form-controls";
import { JobChatButton } from "@/components/ui/job-chat-button";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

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
  const { t, pick, translateCategory } = useLanguage();
  const { navigateToPostJob } = useCustomerProfileGate();
  const [activeTab, setActiveTab] = useState<CustomerJobTabFilter>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<CustomerJobRow | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<CustomerJobRow | null>(null);
  const [busyAction, setBusyAction] = useState<"cancel" | "delete" | null>(null);

  const tabLabels: Record<CustomerJobTabFilter, string> = useMemo(
    () => ({
      all: t("customer.jobs.tab.all"),
      open: t("customer.jobs.tab.open"),
      offers: t("status.Offers received"),
      in_progress: t("customer.jobs.tab.in_progress"),
      completed: t("customer.jobs.tab.completed"),
      closed: pick("Closed", "بند شدہ"),
    }),
    [t, pick]
  );

  const tabItems = useMemo(
    () =>
      TABS.map((tab) => ({
        key: tab.key,
        label: tabLabels[tab.key],
        count: jobs.filter((j) => matchesTab(j, tab.key)).length,
      })),
    [jobs, tabLabels]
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
      header: pick("Job", "کام"),
      sortable: true,
      sortValue: (j) => j.title,
      render: (job) => (
        <div className="min-w-0 max-w-md space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-[var(--text)]">
              {job.title}
            </span>
            {job.urgency === "urgent" && <UrgentMarker />}
            {job.target_professional_id && <StatusChip status="direct" />}
          </div>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {translateCategory(job.category_name)} · {job.area_name}
            {job.target_professional_name
              ? ` · ${pick("Sent to", "بھیجا گیا:")} ${job.target_professional_name}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: pick("Status", "حیثیت"),
      sortable: true,
      sortValue: (j) => j.status,
      render: (job) => <StatusChip status={job.status} />,
    },
    {
      key: "offers",
      header: t("customer.jobs.detail.offers"),
      align: "right",
      sortable: true,
      sortValue: (j) => j.offer_count,
      render: (job) => (
        <span className="tabular-nums text-[var(--text)]">
          {job.offer_count}
          {job.pending_offer_count > 0 ? (
            <span className="text-xs text-[var(--text-muted)]">
              {" "}
              ({job.pending_offer_count} {pick("pending", "زیر التواء")})
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "budget",
      header: pick("Budget", "بجٹ"),
      align: "right",
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text)]">
          {formatBudgetRange(job.budget_min, job.budget_max)}
        </span>
      ),
    },
    {
      key: "created",
      header: pick("Posted", "پوسٹ کی تاریخ"),
      sortable: true,
      sortValue: (j) => j.created_at,
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
          {formatKarachiDate(job.created_at)}
        </span>
      ),
    },
    {
      key: "chat",
      header: "",
      align: "right",
      render: (job) =>
        canChatOnJob(job.status, Boolean(job.assigned_professional_id)) ? (
          <JobChatButton
            jobId={job.id}
            conversationId={job.conversation_id}
            portal="customer"
            size="sm"
            variant="soft"
            label={pick("Chat", "چیٹ")}
          />
        ) : null,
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
    if (
      job.conversation_id &&
      canChatOnJob(job.status, Boolean(job.assigned_professional_id))
    ) {
      items.push({
        key: "chat",
        label: pick("Chat with professional", "پروفیشنل سے چیٹ کریں"),
        icon: <MessageSquare className="h-4 w-4" />,
        href: `/dashboard/messages/${encodeURIComponent(job.conversation_id)}`,
      });
    }
    if (canEdit) {
      items.push({
        key: "edit",
        label: t("common.edit"),
        icon: <Edit3 className="h-4 w-4" />,
        href: `/dashboard/jobs/${job.id}/edit`,
      });
    }
    if (canCancel) {
      items.push({
        key: "cancel",
        label: t("common.cancel"),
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
        label: t("common.delete"),
        icon: <Trash2 className="h-4 w-4" />,
        tone: "destructive",
        dividerBefore: items.length > 0,
        onClick: () => setDeleteTarget(job),
      });
    }
    if (items.length === 0) {
      items.push({
        key: "view",
        label: pick("View details", "تفصیلات دیکھیں"),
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
    <div className="space-y-6">
      <PageHeader
        title="My jobs"
        titleKey="customer.jobs.title"
        description="Track drafts, open requests, incoming offers, active assignments, and completed work."
        descriptionKey="customer.jobs.description"
        primaryAction={{
          label: t("customer.overview.postJob"),
          onClick: navigateToPostJob,
          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <div className="space-y-4">
        <Tabs
          items={tabItems}
          value={activeTab}
          accent="coral"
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
          onRowClick={(job) =>
            router.push(
              job.status === "Draft"
                ? `/dashboard/jobs/${job.id}/edit`
                : `/dashboard/jobs/${job.id}`
            )
          }
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
          emptyState={{
            icon: <FolderOpen className="h-6 w-6" />,
            title: t("customer.empty.noJobsTitle"),
            description: t("customer.empty.noJobsDesc"),
            action: (
              <Button
                onClick={navigateToPostJob}
                icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                {t("customer.overview.postJob")}
              </Button>
            ),
          }}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <label htmlFor="jobs-title-search" className="sr-only">
                {t("common.search")}
              </label>
              <Input
                id="jobs-title-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t("customer.jobs.searchPlaceholder")}
                className="ps-9"
              />
            </div>

            <div className="flex items-center gap-3 text-[13px] tabular-nums text-[var(--text-muted)]">
              <span>
                {filteredJobs.length}{" "}
                {pick(filteredJobs.length === 1 ? "job" : "jobs", "کام")}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="font-medium text-[var(--primary)] transition-colors hover:underline hover:decoration-[var(--secondary)] focus-visible:outline-[var(--secondary)]"
                >
                  {t("common.clearFilters")}
                </button>
              )}
            </div>
          </div>
        }
        renderMobileCard={(job) => (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={job.status} />
              {job.urgency === "urgent" && <UrgentMarker />}
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--text)]">
                {job.title}
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {job.category_name} · {job.area_name}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span className="tabular-nums font-medium text-[var(--text)]">
                {formatBudgetRange(job.budget_min, job.budget_max)}
              </span>
              <div className="flex items-center gap-2">
                <span className="tabular-nums">
                  {job.offer_count} {job.offer_count === 1 ? "offer" : "offers"} ·{" "}
                  {formatKarachiDate(job.created_at)}
                </span>
                {canChatOnJob(
                  job.status,
                  Boolean(job.assigned_professional_id)
                ) && (
                  <JobChatButton
                    jobId={job.id}
                    conversationId={job.conversation_id}
                    portal="customer"
                    size="sm"
                    variant="soft"
                    label={pick("Chat", "چیٹ")}
                  />
                )}
              </div>
            </div>
          </div>
        )}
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
        title={pick("Cancel this job", "یہ کام منسوخ کریں")}
        description={pick(
          "Pending offers will be declined and any assigned professional will be notified.",
          "زیر التواء پیشکشیں مسترد ہو جائیں گی اور تفویض شدہ ماہر کو اطلاع دے دی جائے گی۔"
        )}
        onClose={() => setCancelTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCancelTarget(null)}
            >
              {pick("Keep job", "کام برقرار رکھیں")}
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "cancel"}
              disabled={busyAction !== null}
              onClick={() => void handleConfirmCancel()}
            >
              {busyAction === "cancel"
                ? pick("Cancelling...", "منسوخ ہو رہا ہے...")
                : t("customer.jobs.detail.cancelJob")}
            </Button>
          </>
        }
      >
        <FormField label={pick("Reason for cancellation", "منسوخی کی وجہ")}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={500}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={pick(
                "e.g. Issue resolved or scheduling changed",
                "مثلاً مسئلہ حل ہو گیا یا وقت تبدیل ہو گیا"
              )}
            />
          )}
        </FormField>
      </Dialog>

      <Dialog
        open={deleteTarget !== null}
        title={pick("Delete this job", "یہ کام حذف کریں")}
        description={pick(
          "This permanently removes the job and any pending offers.",
          "اس سے یہ کام اور تمام زیر التواء پیشکشیں مستقل طور پر ختم ہو جائیں گی۔"
        )}
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setDeleteTarget(null)}
            >
              {pick("Keep job", "کام برقرار رکھیں")}
            </Button>
            <Button
              variant="destructive"
              loading={busyAction === "delete"}
              disabled={busyAction !== null}
              onClick={() => void handleConfirmDelete()}
            >
              {busyAction === "delete"
                ? pick("Deleting...", "حذف ہو رہا ہے...")
                : t("customer.jobs.detail.deleteJob")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-muted)]">
          {pick("Are you sure you want to delete", "کیا آپ واقعی حذف کرنا چاہتے ہیں")}{" "}
          <strong>{deleteTarget?.title}</strong>?
        </p>
      </Dialog>
      </div>
    </div>
  );
}
