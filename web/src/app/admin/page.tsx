"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Megaphone,
  RefreshCw,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminOverview } from "@/lib/admin/queries";
import {
  getAdminReviewQueue,
  reloadAdminEngine,
} from "@/lib/api/admin";
import type {
  AdminOverviewStats,
  EngineReloadResponse,
  ReviewQueueItemDto,
} from "@/lib/admin/types";
import { SendAnnouncementDialog } from "@/components/admin/announcement-dialog";
import { AdminAnalyticsSection } from "@/components/analytics/admin-analytics-section";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { ErrorState } from "@/components/ui/empty-state";
import { WakingServerAlert } from "@/components/ui/inline-alert";
import { SkeletonCard } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { StatusChip } from "@/components/ui/status-chip";
import { useToast } from "@/components/ui/toast";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function AdminOverviewPage() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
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
      const overviewData = await fetchAdminOverview(supabase);
      setStats(overviewData);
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
        title: t("admin.engine.reloadSuccess"),
        description: t("admin.engine.reloadSuccessDesc", { version: result.version }),
        tone: "success",
      });
      const queueRes = await getAdminReviewQueue(20);
      setQueueItems(queueRes.items);
    } catch (err) {
      toast({
        title: t("admin.engine.reloadError"),
        description:
          err instanceof Error ? err.message : t("admin.engine.reloadError"),
        tone: "error",
      });
    } finally {
      setReloadingEngine(false);
    }
  }

  const queueColumns: DataTableColumn<ReviewQueueItemDto>[] = [
    {
      key: "type",
      header: t("admin.queue.colType"),
      render: (item) => <StatusChip status={item.kind} />,
    },
    {
      key: "item",
      header: t("admin.queue.colItem"),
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
      header: t("admin.queue.colCreated"),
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
          {t("common.open")}
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.overview.title")}
        description={t("admin.overview.description")}
        primaryAction={{
          label: t("admin.overview.sendAnnouncement"),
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
            aria-label={t("admin.overview.statsLabel")}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              label={t("admin.stat.totalUsers")}
              value={stats.total_users}
              caption={t("admin.stat.newUsers7d", {
                count: stats.new_users_last_7_days,
              })}
              href="/admin/users"
              accent="sky"
              mascotSprite="wave"
            />
            <StatCard
              label={t("admin.stat.pendingApplications")}
              value={stats.pending_applications}
              caption={t("admin.stat.approvedPros", {
                count: stats.professionals_by_status?.approved ?? 0,
              })}
              href="/admin/applications"
              accent="amber"
              mascotPose="checklist"
            />
            <StatCard
              label={t("admin.stat.jobs7d")}
              value={stats.jobs_last_7_days}
              caption={t("admin.stat.completedOverall", {
                count: stats.jobs_by_status?.Completed ?? 0,
              })}
              href="/admin/jobs"
              accent="emerald"
              mascotSprite="run"
            />
            <StatCard
              label={t("admin.stat.disputesReports")}
              value={`${stats.disputed_jobs} / ${stats.open_reports}`}
              caption={t("admin.stat.disputesReportsCaption", {
                disputes: stats.disputed_jobs,
                reports: stats.open_reports,
              })}
              href="/admin/disputes"
              accent="rose"
              mascotPose="confident"
            />
          </section>
        )
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-4 w-1 shrink-0 rounded-full bg-gradient-to-b from-[#0F6B3E] to-[#0D9488]"
              />
              <h2 className="text-base font-semibold text-[var(--text)]">
                {t("admin.queue.title")}
              </h2>
            </div>
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
              {t("admin.queue.desc")}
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
            title: t("admin.queue.emptyTitle"),
            description: t("admin.queue.emptyDesc"),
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

      <AdminAnalyticsSection />

      {/* Compact Engine Statistics & Reload Card at bottom */}
      <Card className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            {t("admin.engine.title")}
          </h2>
          <p className="text-[13px] tabular-nums text-[var(--text-muted)]">
            {engineInfo
              ? t("admin.engine.reloaded", {
                  version: engineInfo.version,
                  time: new Date(engineInfo.reloadedAt).toLocaleTimeString(),
                })
              : t("admin.engine.summary", { count: queueItems.length })}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={reloadingEngine}
          onClick={() => void handleReloadEngine()}
          icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
        >
          {reloadingEngine ? t("admin.engine.reloading") : t("admin.engine.reload")}
        </Button>
      </Card>

      <SendAnnouncementDialog
        open={announcementOpen}
        onClose={() => setAnnouncementOpen(false)}
      />
    </div>
  );
}
