"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckSquare } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  fetchAdminApplications,
  reviewProfessionalApplicationRpc,
} from "@/lib/admin/queries";
import type {
  AdminApplicationRow,
  ApplicationStatus,
} from "@/lib/admin/types";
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

const STATUS_TABS: { key: ApplicationStatus; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "suspended", label: "Suspended" },
];

export default function AdminApplicationsPage() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<ApplicationStatus>("pending");
  const [rows, setRows] = useState<AdminApplicationRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogTarget, setDialogTarget] = useState<{
    applicant: AdminApplicationRow;
    decision: "approved" | "rejected" | "suspended";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const result = await fetchAdminApplications(supabase, activeTab, page, 20);
      setRows(result.rows);
      setTotalCount(result.totalCount);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load professional applications."
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadApplications();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadApplications]);

  function openReviewModal(
    applicant: AdminApplicationRow,
    decision: "approved" | "rejected" | "suspended"
  ) {
    setDialogTarget({ applicant, decision });
    setReviewNote("");
    setDialogError(null);
  }

  async function submitDecision() {
    if (!dialogTarget) return;
    const trimmed = reviewNote.trim();

    setSubmitting(true);
    setDialogError(null);
    try {
      const supabase = createClient();
      await reviewProfessionalApplicationRpc(
        supabase,
        dialogTarget.applicant.profile_id,
        dialogTarget.decision,
        trimmed ||
          `${
            dialogTarget.decision === "approved"
              ? "Approved"
              : dialogTarget.decision === "rejected"
                ? "Rejected"
                : "Suspended"
          } by administrator.`
      );
      toast({
        title: `Application ${dialogTarget.decision}`,
        description: `${dialogTarget.applicant.full_name} updated to ${dialogTarget.decision}.`,
        tone: "success",
      });
      setDialogTarget(null);
      await loadApplications();
    } catch (err) {
      setDialogError(
        err instanceof Error
          ? err.message
          : "Failed to submit application review."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const columns: DataTableColumn<AdminApplicationRow>[] = [
    {
      key: "applicant",
      header: "Applicant",
      render: (row) => (
        <div className="min-w-0 max-w-sm space-y-1">
          <div className="font-medium text-[var(--text)]">{row.full_name}</div>
          <p className="text-xs text-[var(--text-muted)]">
            Phone: {row.phone || "Not provided"}
            {row.cnic ? ` · CNIC: ${row.cnic}` : ""}
          </p>
          {row.bio && (
            <p className="line-clamp-2 text-xs text-[var(--text-muted)]">
              {row.bio}
            </p>
          )}
          {row.review_note && (
            <p className="text-xs text-[var(--text)]">
              Note: {row.review_note}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "trades",
      header: "Trades and areas",
      render: (row) => (
        <div className="max-w-xs space-y-1 text-xs">
          <p className="text-[var(--text)]">
            {row.trades.length > 0 ? row.trades.join(", ") : "None listed"}
          </p>
          <p className="text-[var(--text-muted)]">
            {row.areas.length > 0 ? row.areas.join(", ") : "No areas"}
          </p>
          {row.skills && row.skills.length > 0 && (
            <p className="text-[var(--text-muted)]">
              Skills: {row.skills.join(", ")}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "experience",
      header: "Experience",
      align: "right",
      render: (row) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text)]">
          {row.years_experience ?? 0} yrs
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusChip status={row.status} />,
    },
    {
      key: "applied",
      header: "Applied",
      render: (row) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(row.applied_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  function rowActions(row: AdminApplicationRow): MenuItem[] {
    const items: MenuItem[] = [];
    if (row.status !== "approved") {
      items.push({
        key: "approve",
        label: "Approve",
        onClick: () => openReviewModal(row, "approved"),
      });
    }
    if (row.status !== "rejected") {
      items.push({
        key: "reject",
        label: "Reject",
        onClick: () => openReviewModal(row, "rejected"),
      });
    }
    if (row.status !== "suspended") {
      items.push({
        key: "suspend",
        label: "Suspend",
        tone: "destructive",
        dividerBefore: items.length > 0,
        onClick: () => openReviewModal(row, "suspended"),
      });
    }
    return items;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Applications"
        titleKey="admin.applications.title"
        description="Review professional applicant credentials, trade skills, and coverage areas."
        descriptionKey="admin.applications.description"
      />

      <Tabs
        items={STATUS_TABS}
        value={activeTab}
        ariaLabel="Filter applications by status"
        onChange={(next) => {
          setActiveTab(next);
          setPage(1);
        }}
      />

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.profile_id}
        loading={loading}
        error={error}
        onRetry={() => void loadApplications()}
        rowActions={rowActions}
        emptyState={{
          icon: <CheckSquare className="h-6 w-6" />,
          title: `No ${activeTab} applications`,
          description: "Applications matching this status will appear here.",
        }}
        renderMobileCard={(row) => (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text)]">
                {row.full_name}
              </span>
              <StatusChip status={row.status} />
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {row.years_experience ?? 0} yrs · {row.phone || "No phone"} ·{" "}
              {new Date(row.applied_at).toLocaleDateString()}
            </p>
            <p className="text-xs text-[var(--text)]">
              Trades: {row.trades.join(", ") || "None"}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Areas: {row.areas.join(", ") || "None"}
            </p>
            {row.bio && (
              <p className="text-xs text-[var(--text-muted)]">{row.bio}</p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {row.status !== "approved" && (
                <Button
                  size="sm"
                  onClick={() => openReviewModal(row, "approved")}
                >
                  Approve
                </Button>
              )}
              {row.status !== "rejected" && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openReviewModal(row, "rejected")}
                >
                  Reject
                </Button>
              )}
              {row.status !== "suspended" && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => openReviewModal(row, "suspended")}
                >
                  Suspend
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
          itemLabel: "applications",
        }}
      />

      <Dialog
        open={Boolean(dialogTarget)}
        title={
          dialogTarget
            ? `${
                dialogTarget.decision === "approved"
                  ? "Approve"
                  : dialogTarget.decision === "rejected"
                    ? "Reject"
                    : "Suspend"
              } ${dialogTarget.applicant.full_name}`
            : "Review application"
        }
        description={
          dialogTarget?.decision === "approved"
            ? "Confirm approval so this professional can send offers on customer jobs."
            : "Confirm this decision. You may add a note for the applicant."
        }
        onClose={() => setDialogTarget(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={
                dialogTarget?.decision === "suspended"
                  ? "destructive"
                  : "primary"
              }
              loading={submitting}
              onClick={() => void submitDecision()}
            >
              {submitting ? "Saving..." : "Confirm decision"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Review note">
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder={
                  dialogTarget?.decision === "approved"
                    ? "Add a review note"
                    : "Add a note for the applicant"
                }
              />
            )}
          </FormField>

          {dialogError && <InlineAlert tone="danger">{dialogError}</InlineAlert>}
        </div>
      </Dialog>
    </div>
  );
}
