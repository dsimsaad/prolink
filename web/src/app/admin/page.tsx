"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  Megaphone,
  RefreshCw,
  ShieldAlert,
  Users,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  fetchAdminJobsByDay,
  fetchAdminOverview,
} from "@/lib/admin/queries";
import {
  getAdminReviewQueue,
  reloadAdminEngine,
} from "@/lib/api/admin";
import type {
  AdminOverviewStats,
  DailyJobCount,
  EngineReloadResponse,
  ReviewQueueItemDto,
} from "@/lib/admin/types";
import { SendAnnouncementDialog } from "@/components/admin/announcement-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { BarChart } from "@/components/ui/bar-chart";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ErrorState } from "@/components/ui/empty-state";
import { WakingServerAlert } from "@/components/ui/inline-alert";
import { SkeletonCard } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";

export default function AdminOverviewPage() {
  const { toast } = useToast();
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [dailyJobs, setDailyJobs] = useState<DailyJobCount[]>([]);
  const [queueItems, setQueueItems] = useState<ReviewQueueItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);

  const [reloadingEngine, setReloadingEngine] = useState(false);
  const [engineInfo, setEngineInfo] = useState<EngineReloadResponse | null>(
    null
  );
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    setQueueError(null);

    const supabase = createClient();

    try {
      const [overviewData, byDayData] = await Promise.all([
        fetchAdminOverview(supabase),
        fetchAdminJobsByDay(supabase, 14),
      ]);
      setStats(overviewData);
      setDailyJobs(byDayData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Supabase admin overview."
      );
    }

    try {
      const queueRes = await getAdminReviewQueue(20, {
        onWakingUp: setWakingUp,
      });
      setQueueItems(queueRes.items);
    } catch (err) {
      setQueueError(
        err instanceof Error
          ? err.message
          : "Failed to load the review queue from the Engine API."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  async function handleReloadEngine() {
    setReloadingEngine(true);
    try {
      const result = await reloadAdminEngine({ onWakingUp: setWakingUp });
      setEngineInfo(result);
      toast({
        title: "Engine data reloaded",
        description: `Active state version v${result.version}.`,
        tone: "success",
      });
      const queueRes = await getAdminReviewQueue(20);
      setQueueItems(queueRes.items);
    } catch (err) {
      toast({
        title: "Could not reload engine state",
        description:
          err instanceof Error ? err.message : "Failed to reload engine state.",
        tone: "error",
      });
    } finally {
      setReloadingEngine(false);
    }
  }

  const queueColumns: DataTableColumn<ReviewQueueItemDto>[] = [
    {
      key: "type",
      header: "Type",
      render: (item) => <StatusChip status={item.kind} />,
    },
    {
      key: "item",
      header: "Item",
      render: (item) => (
        <div className="min-w-0 max-w-md space-y-0.5">
          <Link
            href={item.link}
            className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
          >
            {item.title}
          </Link>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {item.subtitle}
          </p>
        </div>
      ),
    },
    {
      key: "created",
      header: "Created",
      render: (item) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(item.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (item) => (
        <Link
          href={item.link}
          className="text-xs font-medium text-[var(--primary)] hover:underline"
        >
          Open
        </Link>
      ),
    },
  ];

  const chartData = dailyJobs.map((entry) => ({
    label: entry.day.slice(5),
    fullLabel: entry.day,
    value: entry.job_count,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="Marketplace metrics, daily job volume, and moderation queue."
        primaryAction={{
          label: "Send announcement",
          icon: <Megaphone className="h-4 w-4" aria-hidden="true" />,
          onClick: () => setAnnouncementOpen(true),
        }}
      />

      <WakingServerAlert visible={wakingUp} />

      {error && (
        <ErrorState
          message={error}
          onRetry={() => void loadData()}
          showWakingHint
        />
      )}

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        stats && (
          <section
            aria-label="Key platform statistics"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              label="Total users"
              value={stats.total_users}
              caption={`+${stats.new_users_last_7_days} in the last 7 days`}
              href="/admin/users"
              icon={<Users className="h-5 w-5" />}
            />
            <StatCard
              label="Pending applications"
              value={stats.pending_applications}
              caption={`${stats.professionals_by_status?.approved ?? 0} approved pros`}
              href="/admin/applications"
              icon={<CheckCircle2 className="h-5 w-5" />}
            />
            <StatCard
              label="Jobs (last 7 days)"
              value={stats.jobs_last_7_days}
              caption={`${stats.jobs_by_status?.Completed ?? 0} completed overall`}
              href="/admin/jobs"
              icon={<Briefcase className="h-5 w-5" />}
            />
            <StatCard
              label="Disputes and reports"
              value={`${stats.disputed_jobs} / ${stats.open_reports}`}
              caption={`${stats.disputed_jobs} disputed · ${stats.open_reports} open reports`}
              href="/admin/disputes"
              icon={<ShieldAlert className="h-5 w-5" />}
            />
          </section>
        )
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Needs attention
              </h2>
              <p className="text-[13px] text-[var(--text-muted)]">
                Prioritized moderation queue (disputes, reports, applications)
              </p>
            </div>
          </div>

          <DataTable
            dense
            columns={queueColumns}
            rows={queueItems.slice(0, 8)}
            getRowKey={(item) => item.key}
            loading={loading && queueItems.length === 0}
            error={queueError}
            onRetry={() => void loadData()}
            showWakingHint
            emptyState={{
              icon: <CheckCircle2 className="h-6 w-6" />,
              title: "Nothing needs attention",
              description: "No disputes, reports, or applications require moderation.",
            }}
            renderMobileCard={(item) => (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <StatusChip status={item.kind} />
                  <span className="text-xs tabular-nums text-[var(--text-muted)]">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <Link
                  href={item.link}
                  className="block text-sm font-medium text-[var(--text)] hover:text-[var(--primary)]"
                >
                  {item.title}
                </Link>
                <p className="text-xs text-[var(--text-muted)]">{item.subtitle}</p>
              </div>
            )}
          />
        </div>

        <Card className="lg:col-span-6 space-y-4">
          <CardHeader
            title="Jobs created per day (last 14 days)"
            description="Daily job creation volume"
            action={
              <Link
                href="/admin/analytics"
                className="text-sm font-medium text-[var(--primary)] hover:underline"
              >
                Full analytics
              </Link>
            }
          />

          {chartData.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-muted)]">
              No daily job statistics available yet.
            </p>
          ) : (
            <BarChart
              data={chartData}
              ariaLabel="Jobs created per day over the last 14 days"
              valueLabel="Jobs"
            />
          )}
        </Card>
      </div>

      {/* Compact Engine Statistics & Reload Card at bottom */}
      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Matching and index engine
          </h2>
          <p className="text-[13px] tabular-nums text-[var(--text-muted)]">
            {engineInfo
              ? `State version v${engineInfo.version} · Reloaded ${new Date(
                  engineInfo.reloadedAt
                ).toLocaleTimeString()}`
              : `${queueItems.length} queued items loaded · Rebuild in-memory search and priority indices`}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={reloadingEngine}
          onClick={() => void handleReloadEngine()}
          icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
        >
          {reloadingEngine ? "Reloading..." : "Reload engine data"}
        </Button>
      </Card>

      <SendAnnouncementDialog
        open={announcementOpen}
        onClose={() => setAnnouncementOpen(false)}
      />
    </div>
  );
}
