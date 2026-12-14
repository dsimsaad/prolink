"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type {
  AnomalyEntityType,
  AnomalyFlagRow,
  AnomalyFlagStatus,
  AnomalyScanResponseDto,
} from "@/lib/admin/types";
import { AdminApiError, runAdminAnomalyScan } from "@/lib/api/admin";
import { AnalyticsKpiCard } from "@/components/analytics/analytics-primitives";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Select, Textarea } from "@/components/ui/form-controls";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

const RULE_LABELS: Record<string, string> = {
  job_budget_outlier: "Unusual budget",
  offer_price_outlier: "Unusual offer price",
  job_velocity: "High job posting velocity",
  offer_velocity: "High offer velocity",
  duplicate_jobs: "Repeated job postings",
  high_cancel_dispute_rate: "High cancellation or dispute rate",
  isolation_forest: "Statistical multivariate hint",
};

const ENTITY_BADGE_CLASSES: Record<AnomalyEntityType, string> = {
  job: "bg-[var(--tile-cobalt-bg)] text-[var(--tile-cobalt-fg)]",
  offer: "bg-[var(--tile-saffron-bg)] text-[var(--tile-saffron-fg)]",
  user: "bg-[var(--tile-sky-bg)] text-[var(--tile-sky-fg)]",
};

function formatRuleLabel(rule: string): string {
  return RULE_LABELS[rule] ?? rule.replace(/_/g, " ");
}

function formatEvidenceKey(key: string): string {
  return key.replace(/_/g, " ");
}

function formatEvidenceValue(val: number): string {
  if (!Number.isFinite(val)) return "—";
  if (Number.isInteger(val)) return val.toLocaleString();
  return val.toFixed(2);
}

function resolveEntityTarget(row: AnomalyFlagRow): {
  href: string | null;
  label: string;
} {
  if (row.entity_type === "job") {
    return {
      href: `/admin/jobs/${row.entity_id}`,
      label: `Job ${row.entity_id.slice(0, 8)}`,
    };
  }
  if (row.entity_type === "offer") {
    return {
      href: row.offer_job_id ? `/admin/jobs/${row.offer_job_id}` : null,
      label: row.offer_job_id
        ? `Offer (job ${row.offer_job_id.slice(0, 8)})`
        : `Offer ${row.entity_id.slice(0, 8)}`,
    };
  }
  if (row.entity_type === "user") {
    return {
      href: `/admin/users?q=${encodeURIComponent(row.entity_id)}`,
      label: `User ${row.entity_id.slice(0, 8)}`,
    };
  }
  return {
    href: null,
    label: `${row.entity_type} ${row.entity_id.slice(0, 8)}`,
  };
}

function normalizeFlagRow(raw: Record<string, unknown>): AnomalyFlagRow {
  const rawReasons = Array.isArray(raw.reasons)
    ? raw.reasons.filter((item): item is string => typeof item === "string")
    : [];
  const rawEvidence: Record<string, number> = {};
  if (
    raw.evidence &&
    typeof raw.evidence === "object" &&
    !Array.isArray(raw.evidence)
  ) {
    for (const [k, v] of Object.entries(
      raw.evidence as Record<string, unknown>
    )) {
      if (typeof v === "number" && Number.isFinite(v)) {
        rawEvidence[k] = v;
      }
    }
  }
  const statusVal = String(raw.status ?? "open");
  const status: AnomalyFlagStatus =
    statusVal === "dismissed" || statusVal === "confirmed" ? statusVal : "open";
  const entityVal = String(raw.entity_type ?? "job");
  const entityType: AnomalyEntityType =
    entityVal === "offer" || entityVal === "user" ? entityVal : "job";

  return {
    id: String(raw.id),
    scan_id: raw.scan_id ? String(raw.scan_id) : null,
    entity_type: entityType,
    entity_id: String(raw.entity_id),
    rule: String(raw.rule ?? ""),
    score: Number(raw.score ?? 0),
    reasons: rawReasons,
    evidence: rawEvidence,
    provenance: String(raw.provenance ?? "live"),
    status,
    created_at: String(raw.created_at),
    reviewed_by: raw.reviewed_by ? String(raw.reviewed_by) : null,
    reviewed_at: raw.reviewed_at ? String(raw.reviewed_at) : null,
    review_note: raw.review_note ? String(raw.review_note) : null,
  };
}

function ScoreBadge({ score }: { score: number }) {
  const pct = Math.max(4, Math.min(100, Math.round(score * 100)));
  const pillClass =
    score >= 0.85
      ? "bg-[var(--danger-soft)] text-[var(--danger)]"
      : score >= 0.7
        ? "bg-[var(--warning-soft)] text-[var(--warning)]"
        : "bg-[var(--brand-soft)] text-[var(--brand)]";
  const barClass =
    score >= 0.85
      ? "bg-[var(--danger)]"
      : score >= 0.7
        ? "bg-[var(--warning)]"
        : "bg-[var(--primary)]";

  return (
    <div className="w-24 space-y-1.5">
      <span
        className={cn(
          "inline-flex rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
          pillClass
        )}
      >
        {score.toFixed(3)}
      </span>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div
          className={cn("h-full rounded-full", barClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function AnomaliesTabClient() {
  const { toast } = useToast();
  const [flags, setFlags] = useState<AnomalyFlagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wakingUp, setWakingUp] = useState(false);

  const [scanDays, setScanDays] = useState("7");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lastScanResult, setLastScanResult] =
    useState<AnomalyScanResponseDto | null>(null);

  const [statusFilter, setStatusFilter] = useState<"all" | AnomalyFlagStatus>(
    "all"
  );
  const [ruleFilter, setRuleFilter] = useState<string>("all");
  const [entityFilter, setEntityFilter] = useState<"all" | AnomalyEntityType>(
    "all"
  );

  const [reviewTarget, setReviewTarget] = useState<{
    flag: AnomalyFlagRow;
    decision: "dismissed" | "confirmed";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadFlags = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: fetchError } = await supabase
        .from("anomaly_flags")
        .select(
          "id, scan_id, entity_type, entity_id, rule, score, reasons, evidence, provenance, status, created_at, reviewed_by, reviewed_at, review_note"
        )
        .order("created_at", { ascending: false })
        .limit(200);

      if (fetchError) {
        setError(fetchError.message);
        setFlags([]);
        return;
      }

      const mapped = ((data ?? []) as Record<string, unknown>[]).map(
        normalizeFlagRow
      );

      // Resolve job_id for offer flags so admins can jump straight to the parent job.
      const offerIds = mapped
        .filter((f) => f.entity_type === "offer")
        .map((f) => f.entity_id);
      if (offerIds.length > 0) {
        const { data: offersData } = await supabase
          .from("offers")
          .select("id, job_id")
          .in("id", offerIds);
        const offerJobMap = new Map<string, string>();
        for (const row of (offersData ?? []) as Array<{
          id: string;
          job_id: string;
        }>) {
          offerJobMap.set(row.id, row.job_id);
        }
        for (const flag of mapped) {
          if (flag.entity_type === "offer") {
            flag.offer_job_id = offerJobMap.get(flag.entity_id) ?? null;
          }
        }
      }

      setFlags(mapped);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load anomaly signals."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadFlags();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadFlags]);

  async function handleRunScan() {
    setScanning(true);
    setScanError(null);
    try {
      const result = await runAdminAnomalyScan(Number(scanDays) || 7, {
        onWakingUp: setWakingUp,
      });
      setLastScanResult(result);
      toast({
        title: "Unusual-activity scan finished",
        description: `Scanned ${result.jobsScanned} jobs and ${result.offersScanned} offers. Returned ${result.flagsReturned} signals (${result.flagsUpserted} updated).`,
        tone: "success",
      });
      await loadFlags();
    } catch (err) {
      const msg =
        err instanceof AdminApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "The analysis service is not available right now.";
      setScanError(msg);
      toast({
        title: "Scan did not complete",
        description: msg,
        tone: "error",
      });
    } finally {
      setScanning(false);
    }
  }

  function openReviewDialog(
    flag: AnomalyFlagRow,
    decision: "dismissed" | "confirmed"
  ) {
    setReviewTarget({ flag, decision });
    setReviewNote("");
    setReviewError(null);
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget) return;
    const cleanNote = reviewNote.trim();
    if (cleanNote.length < 5) {
      setReviewError("Please enter a review note of at least 5 characters.");
      return;
    }

    setSubmittingReview(true);
    setReviewError(null);
    try {
      const supabase = createClient();
      const { error: rpcErr } = await supabase.rpc(
        "admin_review_anomaly_flag",
        {
          p_id: reviewTarget.flag.id,
          p_status: reviewTarget.decision,
          p_note: cleanNote,
        }
      );
      if (rpcErr) {
        setReviewError(rpcErr.message);
        return;
      }
      toast({
        title:
          reviewTarget.decision === "confirmed"
            ? "Signal confirmed and logged"
            : "Signal dismissed and logged",
        tone: "success",
      });
      setReviewTarget(null);
      await loadFlags();
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : "Could not save review decision."
      );
    } finally {
      setSubmittingReview(false);
    }
  }

  const counts = useMemo(() => {
    let open = 0;
    let dismissed = 0;
    let confirmed = 0;
    let latestCreated: string | null = null;
    for (const f of flags) {
      if (f.status === "open") open += 1;
      else if (f.status === "dismissed") dismissed += 1;
      else if (f.status === "confirmed") confirmed += 1;
      if (
        !latestCreated ||
        Date.parse(f.created_at) > Date.parse(latestCreated)
      ) {
        latestCreated = f.created_at;
      }
    }
    return { open, dismissed, confirmed, latestCreated };
  }, [flags]);

  const availableRules = useMemo(() => {
    const set = new Set<string>();
    for (const f of flags) set.add(f.rule);
    return Array.from(set).sort();
  }, [flags]);

  const filteredFlags = useMemo(() => {
    return flags.filter((f) => {
      if (statusFilter !== "all" && f.status !== statusFilter) return false;
      if (ruleFilter !== "all" && f.rule !== ruleFilter) return false;
      if (entityFilter !== "all" && f.entity_type !== entityFilter) return false;
      return true;
    });
  }, [flags, statusFilter, ruleFilter, entityFilter]);

  const columns: DataTableColumn<AnomalyFlagRow>[] = useMemo(
    () => [
      {
        key: "entity",
        header: "Target",
        render: (row) => {
          const target = resolveEntityTarget(row);
          return (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    ENTITY_BADGE_CLASSES[row.entity_type]
                  )}
                >
                  {row.entity_type}
                </span>
                {target.href ? (
                  <Link
                    href={target.href}
                    className="text-sm font-medium text-[var(--primary)] hover:underline"
                  >
                    {target.label}
                  </Link>
                ) : (
                  <span className="text-sm font-medium text-[var(--text)]">
                    {target.label}
                  </span>
                )}
              </div>
              <StatusChip status={row.status} />
            </div>
          );
        },
      },
      {
        key: "rule",
        header: "Signal",
        render: (row) => (
          <div className="max-w-md space-y-1.5">
            <p className="text-sm font-semibold text-[var(--text)]">
              {formatRuleLabel(row.rule)}
            </p>
            {row.reasons.length > 0 && (
              <ul className="list-disc space-y-0.5 ps-4 text-xs text-[var(--text-muted)]">
                {row.reasons.map((r, idx) => (
                  <li key={idx}>{r}</li>
                ))}
              </ul>
            )}
            {row.review_note && (
              <p className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/50 px-2.5 py-1.5 text-xs text-[var(--text-muted)]">
                <strong className="text-[var(--text)]">Review note:</strong>{" "}
                {row.review_note}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "score",
        header: "Score",
        render: (row) => <ScoreBadge score={row.score} />,
      },
      {
        key: "evidence",
        header: "Evidence",
        render: (row) => {
          const entries = Object.entries(row.evidence).slice(0, 5);
          if (entries.length === 0) {
            return <span className="text-xs text-[var(--text-muted)]">—</span>;
          }
          return (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/45 px-2.5 py-2 text-xs">
              {entries.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="truncate text-[var(--text-muted)]">
                    {formatEvidenceKey(k)}
                  </dt>
                  <dd className="text-right font-semibold tabular-nums text-[var(--text)]">
                    {formatEvidenceValue(v)}
                  </dd>
                </div>
              ))}
            </dl>
          );
        },
      },
      {
        key: "created",
        header: "Flagged",
        render: (row) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
            {new Date(row.created_at).toLocaleString()}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <WakingServerAlert visible={wakingUp} />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <AnalyticsKpiCard
          label="Open signals"
          value={counts.open}
          subtitle="Waiting for admin review"
          icon={<AlertTriangle className="h-5 w-5" />}
          accent="amber"
        />
        <AnalyticsKpiCard
          label="Confirmed"
          value={counts.confirmed}
          subtitle="Verified unusual activity"
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="rose"
        />
        <AnalyticsKpiCard
          label="Dismissed"
          value={counts.dismissed}
          subtitle="Reviewed and cleared"
          icon={<XCircle className="h-5 w-5" />}
          accent="teal"
        />
        <AnalyticsKpiCard
          label="Latest signal"
          value={
            counts.latestCreated
              ? new Date(counts.latestCreated).toLocaleDateString()
              : "None"
          }
          subtitle={
            counts.latestCreated
              ? new Date(counts.latestCreated).toLocaleTimeString()
              : "Run a scan to inspect recent activity"
          }
          icon={<Clock className="h-5 w-5" />}
          accent="sky"
        />
      </div>

      {/* Scan Controls */}
      <Card className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-2">
            <CardHeader
              title="Run unusual-activity scan"
              className="border-b-0 pb-0"
            />
            {lastScanResult && (
              <p className="inline-flex items-center gap-2 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-3 py-1 text-xs font-medium tabular-nums text-[var(--brand)]">
                Scanned {lastScanResult.jobsScanned} jobs ·{" "}
                {lastScanResult.offersScanned} offers ·{" "}
                {lastScanResult.flagsReturned} signals
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <FormField label="Lookback window">
                {({ id }) => (
                  <Select
                    id={id}
                    value={scanDays}
                    onChange={(e) => setScanDays(e.target.value)}
                  >
                    <option value="1">Last 1 day</option>
                    <option value="3">Last 3 days</option>
                    <option value="7">Last 7 days</option>
                    <option value="14">Last 14 days</option>
                    <option value="30">Last 30 days</option>
                  </Select>
                )}
              </FormField>
            </div>
            <Button
              type="button"
              loading={scanning}
              disabled={scanning}
              onClick={() => void handleRunScan()}
              icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            >
              {scanning ? "Scanning..." : "Run scan"}
            </Button>
          </div>
        </div>

        {scanError && (
          <InlineAlert
            tone="danger"
            title="Scan did not complete"
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={scanning}
                disabled={scanning}
                onClick={() => void handleRunScan()}
              >
                Retry scan
              </Button>
            }
          >
            {scanError}
          </InlineAlert>
        )}
      </Card>

      {/* Signals Table */}
      <DataTable
        columns={columns}
        rows={filteredFlags}
        getRowKey={(row) => row.id}
        loading={loading}
        error={error}
        onRetry={() => void loadFlags()}
        hasActiveFilters={
          statusFilter !== "all" ||
          ruleFilter !== "all" ||
          entityFilter !== "all"
        }
        onClearFilters={() => {
          setStatusFilter("all");
          setRuleFilter("all");
          setEntityFilter("all");
        }}
        toolbar={
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Status">
              {({ id }) => (
                <Select
                  id={id}
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as "all" | AnomalyFlagStatus)
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="open">Open</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="dismissed">Dismissed</option>
                </Select>
              )}
            </FormField>
            <FormField label="Signal rule">
              {({ id }) => (
                <Select
                  id={id}
                  value={ruleFilter}
                  onChange={(e) => setRuleFilter(e.target.value)}
                >
                  <option value="all">All rules</option>
                  {availableRules.map((r) => (
                    <option key={r} value={r}>
                      {formatRuleLabel(r)}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
            <FormField label="Entity type">
              {({ id }) => (
                <Select
                  id={id}
                  value={entityFilter}
                  onChange={(e) =>
                    setEntityFilter(e.target.value as "all" | AnomalyEntityType)
                  }
                >
                  <option value="all">All types</option>
                  <option value="job">Job</option>
                  <option value="offer">Offer</option>
                  <option value="user">User</option>
                </Select>
              )}
            </FormField>
          </div>
        }
        rowActions={(row) => [
          {
            key: "confirm",
            label: "Confirm signal",
            icon: <CheckCircle2 className="h-4 w-4" />,
            disabled: row.status === "confirmed",
            onClick: () => openReviewDialog(row, "confirmed"),
          },
          {
            key: "dismiss",
            label: "Dismiss signal",
            icon: <XCircle className="h-4 w-4" />,
            disabled: row.status === "dismissed",
            onClick: () => openReviewDialog(row, "dismissed"),
          },
        ]}
        renderMobileCard={(row) => {
          const target = resolveEntityTarget(row);
          const entries = Object.entries(row.evidence).slice(0, 4);
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                      ENTITY_BADGE_CLASSES[row.entity_type]
                    )}
                  >
                    {row.entity_type}
                  </span>
                  {target.href ? (
                    <Link
                      href={target.href}
                      className="text-sm font-semibold text-[var(--primary)] hover:underline"
                    >
                      {target.label}
                    </Link>
                  ) : (
                    <span className="text-sm font-semibold text-[var(--text)]">
                      {target.label}
                    </span>
                  )}
                </div>
                <StatusChip status={row.status} />
              </div>

              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--text)]">
                  {formatRuleLabel(row.rule)}
                </p>
                {row.reasons.length > 0 && (
                  <ul className="list-disc space-y-0.5 ps-4 text-xs text-[var(--text-muted)]">
                    {row.reasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <ScoreBadge score={row.score} />
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                  {new Date(row.created_at).toLocaleDateString()}
                </span>
              </div>

              {entries.length > 0 && (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/45 px-2.5 py-2 text-xs">
                  {entries.map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="truncate text-[var(--text-muted)]">
                        {formatEvidenceKey(k)}
                      </dt>
                      <dd className="text-right font-semibold tabular-nums text-[var(--text)]">
                        {formatEvidenceValue(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={row.status === "confirmed"}
                  onClick={() => openReviewDialog(row, "confirmed")}
                  icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                >
                  Confirm
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={row.status === "dismissed"}
                  onClick={() => openReviewDialog(row, "dismissed")}
                  icon={<XCircle className="h-3.5 w-3.5" />}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          );
        }}
        emptyState={{
          icon: <ShieldCheck className="h-6 w-6" />,
          title: "No unusual-activity signals",
          description:
            "Run a scan above or adjust your filters to inspect flagged activity.",
        }}
      />

      {/* Review Decision Dialog */}
      <Dialog
        open={reviewTarget !== null}
        onClose={() => {
          if (!submittingReview) setReviewTarget(null);
        }}
        title={
          reviewTarget?.decision === "confirmed"
            ? "Confirm signal for review"
            : "Dismiss signal"
        }
        description={
          reviewTarget
            ? `${formatRuleLabel(reviewTarget.flag.rule)} (${reviewTarget.flag.entity_type} ${reviewTarget.flag.entity_id.slice(0, 8)}). This logs an audit entry and does not suspend any account.`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={submittingReview}
              onClick={() => setReviewTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="anomaly-review-form"
              loading={submittingReview}
              disabled={submittingReview}
            >
              Save decision
            </Button>
          </>
        }
      >
        <form
          id="anomaly-review-form"
          onSubmit={(e) => void handleSubmitReview(e)}
          className="space-y-4"
        >
          <FormField
            label="Review note"
            required
            error={reviewError ?? undefined}
          >
            {({ id, describedBy }) => (
              <div className="space-y-1.5">
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  required
                  minLength={5}
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => {
                    setReviewNote(e.target.value);
                    if (reviewError) setReviewError(null);
                  }}
                  placeholder="Describe why this signal is dismissed or confirmed..."
                />
                <p className="text-[12px] text-[var(--text-muted)]">
                  At least 5 characters explaining what you observed.
                </p>
              </div>
            )}
          </FormField>
        </form>
      </Dialog>
    </div>
  );
}
