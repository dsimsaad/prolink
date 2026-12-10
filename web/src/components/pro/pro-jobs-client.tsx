"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase } from "lucide-react";
import { canChatOnJob } from "@/lib/chat/open-job-chat";
import {
  formatBudgetRange,
  formatKarachiDate,
  formatPkr,
} from "@/lib/customer/format";
import type { ProfessionalAssignedJobRow } from "@/lib/pro/types";
import { ButtonLink } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { JobChatButton } from "@/components/ui/job-chat-button";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";
import { useLanguage } from "@/lib/i18n/LanguageContext";

type JobTabKey = "active" | "completed" | "closed";

const PAGE_SIZE = 20;

export function ProJobsClient({
  initialJobs,
  initialTab = "active",
}: {
  initialJobs: ProfessionalAssignedJobRow[];
  initialTab?: JobTabKey;
}) {
  const router = useRouter();
  const { t, pick, translateCategory } = useLanguage();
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

  const tabItems = useMemo(
    () => [
      { key: "active" as JobTabKey, label: t("status.active"), count: activeJobs.length },
      {
        key: "completed" as JobTabKey,
        label: t("status.Completed"),
        count: completedJobs.length,
      },
      { key: "closed" as JobTabKey, label: pick("Closed", "بند شدہ"), count: closedJobs.length },
    ],
    [activeJobs.length, completedJobs.length, closedJobs.length, t, pick]
  );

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

  const columns: DataTableColumn<ProfessionalAssignedJobRow>[] = useMemo(
    () => [
    {
      key: "title",
      header: pick("Job", "کام"),
      sortable: true,
      sortValue: (j) => j.title,
      render: (job) => (
        <div className="min-w-0 max-w-md space-y-0.5">
          <span className="font-medium text-[var(--text)]">
            {job.title}
          </span>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {translateCategory(job.category_name)} · {job.area_name}
            {job.status === "In progress" && job.professional_marked_done_at
              ? ` · ${pick("Waiting for customer to confirm", "صارف کی تصدیق کا انتظار ہے")}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: t("shell.role.Customer"),
      render: (job) => (
        <span className="text-[var(--text)]">{job.customer_name}</span>
      ),
    },
    {
      key: "quote",
      header: pick("Agreed quote", "طے شدہ قیمت"),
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
      header: pick("Status", "حیثیت"),
      render: (job) => <StatusChip status={job.status} />,
    },
    {
      key: "updated",
      header: pick("Updated", "اپڈیٹ"),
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
      render: (job) =>
        canChatOnJob(job.status, true) ? (
          <div className="inline-flex items-center justify-end">
            <JobChatButton
              jobId={job.id}
              conversationId={job.conversation_id}
              portal="professional"
              size="sm"
              variant="soft"
              label={pick("Chat", "چیٹ")}
            />
          </div>
        ) : null,
    },
  ],
  [pick, t, translateCategory]
);

  return (
    <div className="space-y-4">
      <Tabs
        items={tabItems}
        value={activeTab}
        accent="coral"
        ariaLabel={pick("Filter assigned jobs by status", "حیثیت کے مطابق کام فلٹر کریں")}
        onChange={(next) => {
          setActiveTab(next);
          setPage(1);
        }}
      />

      <DataTable
        columns={columns}
        rows={pageItems}
        getRowKey={(j) => j.id}
        onRowClick={(job) => router.push(`/pro/jobs/${job.id}`)}
        emptyState={{
          icon: <Briefcase className="h-6 w-6" />,
          title:
            activeTab === "active"
              ? pick("No active jobs", "کوئی فعال کام موجود نہیں")
              : activeTab === "completed"
                ? pick("No completed jobs", "کوئی مکمل کام موجود نہیں")
                : pick("No closed jobs", "کوئی بند کام موجود نہیں"),
          description:
            activeTab === "active"
              ? pick(
                  "When a customer accepts your offer, the assigned job appears here.",
                  "جب کوئی صارف آپ کی پیشکش منظور کرے گا تو تفویض شدہ کام یہاں نظر آئے گا۔"
                )
              : pick(
                  "Jobs in this status will appear here.",
                  "اس حیثیت کے کام یہاں نظر آئیں گے۔"
                ),
          action:
            activeTab === "active" ? (
              <ButtonLink href="/pro/opportunities">
                {t("pro.overview.browseOpportunities")}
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
              <p className="text-sm font-semibold text-[var(--text)]">
                {job.title}
              </p>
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
              <div className="flex items-center gap-2">
                {canChatOnJob(job.status, true) && (
                  <JobChatButton
                    jobId={job.id}
                    conversationId={job.conversation_id}
                    portal="professional"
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
          totalCount: visibleJobs.length,
          onPageChange: setPage,
          itemLabel: "jobs",
        }}
      />
    </div>
  );
}
