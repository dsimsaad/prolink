"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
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

const AdminAnalyticsSection = dynamic(
  () =>
    import("@/components/analytics/admin-analytics-section").then(
      (m) => m.AdminAnalyticsSection
    ),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="h-[340px] rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)]"
      />
    ),
  }
);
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
import { formatNumberPk, formatPkrCompact } from "@/lib/analytics/format";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export default function AdminOverviewPage() {
  const { toast } = useToast();
  const { t, pick } = useLanguage();
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [revenueSummary, setRevenueSummary] = useState<{
    totalGmvPkr: number;
    platformProfitPkr: number;
  }>({ totalGmvPkr: 0, platformProfitPkr: 0 });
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

    const [overviewRes, queueRes, analyticsRes] = await Promise.allSettled([
      fetchAdminOverview(supabase),
      getAdminReviewQueue(20, { onWakingUp: setWakingUp }),
      fetch("/api/admin/analytics?range=all", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
    ]);

    if (overviewRes.status === "fulfilled") {
      setStats(overviewRes.value);
    } else {
      const err = overviewRes.reason;
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load Supabase admin overview."
      );
    }

    if (
      analyticsRes.status === "fulfilled" &&
      analyticsRes.value &&
      typeof analyticsRes.value === "object"
    ) {
      const a = analyticsRes.value as {
        totalGmvPkr?: number;
        platformProfitPkr?: number;
      };
      setRevenueSummary({
        totalGmvPkr: Number(a.totalGmvPkr ?? 0),
        platformProfitPkr: Number(a.platformProfitPkr ?? 0),
      });
    }

    if (queueRes.status === "fulfilled") {
      setQueueItems(queueRes.value.items);
    } else {
      const err = queueRes.reason;
      setQueueError(
        err instanceof Error
          ? err.message
          : "Failed to load the review queue from the Engine API."
      );
    }

    setLoading(false);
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

  const queueColumns: DataTableColumn<ReviewQueueItemDto>[] = useMemo(
    () => [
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
            prefetch={false}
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
          prefetch={false}
          className="text-xs font-medium text-[var(--primary)] hover:underline"
        >
          {t("common.open")}
        </Link>
      ),
    },
  ],
  [t]
);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.overview.title")}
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
        <div className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        stats && (
          <section
            aria-label={t("admin.overview.statsLabel")}
            className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
          >
            <StatCard
              label={pick("Revenue", "آمدنی")}
              value={formatPkrCompact(revenueSummary.totalGmvPkr)}
              href="/admin/analytics"
              accent="emerald"
              mascotPose="confident"
            />
            <StatCard
              label={pick("ProLink profit", "ProLink منافع")}
              value={formatPkrCompact(revenueSummary.platformProfitPkr)}
              href="/admin/analytics"
              accent="amber"
              mascotPose="checklist"
            />
            <StatCard
              label={t("admin.stat.totalUsers")}
              value={formatNumberPk(stats.total_users)}
              href="/admin/users"
              accent="sky"
              mascotSprite="wave"
            />
            <StatCard
              label={pick("Total jobs", "کل کام")}
              value={formatNumberPk(
                Object.values(stats.jobs_by_status ?? {}).reduce(
                  (sum, count) => sum + Number(count ?? 0),
                  0
                )
              )}
              href="/admin/jobs"
              accent="teal"
              mascotSprite="run"
            />
          </section>
        )
      )}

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
              prefetch={false}
              className="block text-sm font-medium text-[var(--text)] hover:text-[var(--primary)]"
            >
              {item.title}
            </Link>
            <p className="text-xs text-[var(--text-muted)]">{item.subtitle}</p>
          </div>
        )}
      />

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
