"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminJobs } from "@/lib/admin/queries";
import type { AdminJobRow } from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { useAdminViewer } from "@/components/shell/shell-context";
import { ButtonLink } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { StatusChip } from "@/components/ui/status-chip";

export default function AdminDisputesPage() {
  const { refreshOpenDisputes } = useAdminViewer();
  const [rows, setRows] = useState<AdminJobRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDisputes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const result = await fetchAdminJobs(supabase, {
        status: "Disputed",
        page,
        pageSize: 20,
      });
      setRows(result.rows);
      setTotalCount(result.totalCount);
      refreshOpenDisputes();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load disputed jobs."
      );
    } finally {
      setLoading(false);
    }
  }, [page, refreshOpenDisputes]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDisputes();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDisputes]);

  const columns: DataTableColumn<AdminJobRow>[] = [
    {
      key: "job",
      header: "Disputed job",
      render: (job) => (
        <div className="min-w-0 max-w-sm space-y-0.5">
          <Link
            href={`/admin/disputes/${job.id}`}
            className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
          >
            {job.title}
          </Link>
          <p className="line-clamp-1 text-xs text-[var(--text-muted)]">
            {job.description}
          </p>
        </div>
      ),
    },
    {
      key: "location",
      header: "Category and area",
      render: (job) => (
        <div className="text-xs">
          <p className="font-medium text-[var(--text)]">{job.category_name}</p>
          <p className="text-[var(--text-muted)]">{job.area_name}</p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (job) => <span>{job.customer_name}</span>,
    },
    {
      key: "professional",
      header: "Assigned professional",
      render: (job) => (
        <span className="text-[var(--text-muted)]">
          {job.assigned_professional_name || "Unassigned"}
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
      render: (job) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(job.updated_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (job) => (
        <ButtonLink href={`/admin/disputes/${job.id}`} size="sm">
          Resolve
        </ButtonLink>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Disputes"
        titleKey="admin.disputes.title"
      />

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(j) => j.id}
        loading={loading}
        error={error}
        onRetry={() => void loadDisputes()}
        emptyState={{
          icon: <AlertTriangle className="h-6 w-6" />,
          title: "No disputed jobs",
          description: "Disputed jobs requiring resolution will appear here.",
        }}
        renderMobileCard={(job) => (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <StatusChip status={job.status} />
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                {new Date(job.updated_at).toLocaleDateString()}
              </span>
            </div>
            <Link
              href={`/admin/disputes/${job.id}`}
              className="block text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
            >
              {job.title}
            </Link>
            <p className="text-xs text-[var(--text-muted)]">
              {job.customer_name} · {job.assigned_professional_name || "Unassigned"}
            </p>
            <ButtonLink href={`/admin/disputes/${job.id}`} size="sm">
              Review and resolve
            </ButtonLink>
          </div>
        )}
        pagination={{
          page,
          pageSize: 20,
          totalCount,
          onPageChange: setPage,
          itemLabel: "disputes",
        }}
      />
    </div>
  );
}
