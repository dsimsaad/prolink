"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminReports, resolveReportRpc } from "@/lib/admin/queries";
import type { AdminReportRow, ReportStatus } from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Textarea } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import type { MenuItem } from "@/components/ui/popover";
import { StatusChip } from "@/components/ui/status-chip";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

const REPORT_STATUS_FILTERS: { key: "all" | ReportStatus; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "reviewing", label: "Reviewing" },
  { key: "resolved", label: "Resolved" },
  { key: "dismissed", label: "Dismissed" },
];

export default function AdminReportsPage() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<"all" | ReportStatus>(
    "open"
  );
  const [rows, setRows] = useState<AdminReportRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogTarget, setDialogTarget] = useState<{
    report: AdminReportRow;
    nextStatus: "reviewing" | "resolved" | "dismissed";
  } | null>(null);
  const [note, setNote] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const result = await fetchAdminReports(
        supabase,
        statusFilter === "all" ? "" : statusFilter,
        page,
        20
      );
      setRows(result.rows);
      setTotalCount(result.totalCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load user reports."
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports]);

  async function handleConfirmReportAction() {
    if (!dialogTarget) return;
    const trimmed = note.trim();

    if (
      (dialogTarget.nextStatus === "resolved" ||
        dialogTarget.nextStatus === "dismissed") &&
      trimmed.length < 3
    ) {
      setDialogError(
        "A resolution note is required when resolving or dismissing a report."
      );
      return;
    }

    setSubmitting(true);
    setDialogError(null);
    try {
      const supabase = createClient();
      await resolveReportRpc(
        supabase,
        dialogTarget.report.id,
        dialogTarget.nextStatus,
        trimmed || "Marked under review by administrator"
      );
      toast({
        title: `Report marked ${dialogTarget.nextStatus}`,
        tone: "success",
      });
      setDialogTarget(null);
      await loadReports();
    } catch (err) {
      setDialogError(
        err instanceof Error ? err.message : "Failed to update report."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const columns: DataTableColumn<AdminReportRow>[] = [
    {
      key: "reason",
      header: "Report",
      render: (report) => (
        <div className="min-w-0 max-w-md space-y-1">
          <div className="font-medium text-[var(--text)]">{report.reason}</div>
          {report.details && (
            <p className="line-clamp-2 text-xs text-[var(--text-muted)]">
              {report.details}
            </p>
          )}
          {report.resolution_note && (
            <p className="text-xs text-[var(--text)]">
              Resolution: {report.resolution_note}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "target",
      header: "Target",
      render: (report) => (
        <div className="space-y-0.5 text-xs">
          {report.target_user_id && (
            <p className="text-[var(--text)]">
              User: {report.target_user_name}
            </p>
          )}
          {report.target_job_id && (
            <Link
              href={`/admin/jobs/${report.target_job_id}`}
              className="font-medium text-[var(--primary)] hover:underline"
            >
              {report.target_job_title}
            </Link>
          )}
        </div>
      ),
    },
    {
      key: "reporter",
      header: "Reporter",
      render: (report) => (
        <span className="text-[var(--text-muted)]">{report.reporter_name}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (report) => <StatusChip status={report.status} />,
    },
    {
      key: "created",
      header: "Reported",
      render: (report) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(report.created_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  function rowActions(report: AdminReportRow): MenuItem[] {
    const items: MenuItem[] = [];
    if (report.status !== "reviewing") {
      items.push({
        key: "reviewing",
        label: "Mark reviewing",
        onClick: () => {
          setDialogTarget({ report, nextStatus: "reviewing" });
          setNote(report.resolution_note ?? "");
          setDialogError(null);
        },
      });
    }
    if (report.status !== "resolved") {
      items.push({
        key: "resolved",
        label: "Resolve",
        onClick: () => {
          setDialogTarget({ report, nextStatus: "resolved" });
          setNote("");
          setDialogError(null);
        },
      });
    }
    if (report.status !== "dismissed") {
      items.push({
        key: "dismissed",
        label: "Dismiss",
        onClick: () => {
          setDialogTarget({ report, nextStatus: "dismissed" });
          setNote("");
          setDialogError(null);
        },
      });
    }
    return items;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        titleKey="admin.reports.title"
        description="Investigate user-submitted reports regarding users or jobs and record moderation decisions."
        descriptionKey="admin.reports.description"
      />

      <Tabs
        items={REPORT_STATUS_FILTERS}
        value={statusFilter}
        ariaLabel="Filter reports by status"
        onChange={(next) => {
          setStatusFilter(next);
          setPage(1);
        }}
      />

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(r) => r.id}
        loading={loading}
        error={error}
        onRetry={() => void loadReports()}
        rowActions={rowActions}
        emptyState={{
          icon: <Activity className="h-6 w-6" />,
          title: "No reports found",
          description: "No reports match this status filter.",
        }}
        renderMobileCard={(report) => (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <StatusChip status={report.status} />
              <span className="text-xs tabular-nums text-[var(--text-muted)]">
                {new Date(report.created_at).toLocaleDateString()}
              </span>
            </div>
            <p className="text-sm font-semibold text-[var(--text)]">
              {report.reason}
            </p>
            {report.details && (
              <p className="text-xs text-[var(--text-muted)]">
                {report.details}
              </p>
            )}
            <p className="text-xs text-[var(--text-muted)]">
              Reported by {report.reporter_name}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {report.status !== "reviewing" && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDialogTarget({ report, nextStatus: "reviewing" });
                    setNote(report.resolution_note ?? "");
                    setDialogError(null);
                  }}
                >
                  Mark reviewing
                </Button>
              )}
              {report.status !== "resolved" && (
                <Button
                  size="sm"
                  onClick={() => {
                    setDialogTarget({ report, nextStatus: "resolved" });
                    setNote("");
                    setDialogError(null);
                  }}
                >
                  Resolve
                </Button>
              )}
              {report.status !== "dismissed" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDialogTarget({ report, nextStatus: "dismissed" });
                    setNote("");
                    setDialogError(null);
                  }}
                >
                  Dismiss
                </Button>
              )}
            </div>
          </div>
        )}
        pagination={{
          page,
          pageSize: 20,
          totalCount,
          onPageChange: setPage,
          itemLabel: "reports",
        }}
      />

      <Dialog
        open={Boolean(dialogTarget)}
        title={
          dialogTarget
            ? `${
                dialogTarget.nextStatus === "resolved"
                  ? "Resolve"
                  : dialogTarget.nextStatus === "dismissed"
                    ? "Dismiss"
                    : "Mark reviewing"
              } report`
            : "Update report"
        }
        description="Record a clear note explaining how this report was handled."
        onClose={() => setDialogTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogTarget(null)}>
              Cancel
            </Button>
            <Button
              loading={submitting}
              onClick={() => void handleConfirmReportAction()}
            >
              {submitting ? "Saving..." : "Confirm"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField
            label="Note"
            required={dialogTarget?.nextStatus !== "reviewing"}
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Enter investigation notes or resolution summary"
              />
            )}
          </FormField>

          {dialogError && <InlineAlert tone="danger">{dialogError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
