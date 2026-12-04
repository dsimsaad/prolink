"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LineChart, MapPin } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fetchAdminJobsByArea, fetchAdminJobsByDay } from "@/lib/admin/queries";
import {
  getAdminFunnelAnalytics,
  getAdminTopAreas,
  getAdminTopCategories,
} from "@/lib/api/admin";
import type {
  AreaDemandCount,
  DailyJobCount,
  FunnelAnalyticsDto,
  RankedGroupCountDto,
} from "@/lib/admin/types";
import type { GeoArea, MapDemandCircle } from "@/lib/geo/helpers";
import { AdminAnalyticsSection } from "@/components/analytics/admin-analytics-section";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { PageHeader } from "@/components/shell/page-header";
import { BarChart, HorizontalBarChart } from "@/components/ui/bar-chart";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/empty-state";
import { SkeletonPage } from "@/components/ui/skeleton";

export default function AdminAnalyticsPage() {
  const [funnel, setFunnel] = useState<FunnelAnalyticsDto | null>(null);
  const [topCategories, setTopCategories] = useState<RankedGroupCountDto[]>([]);
  const [topAreas, setTopAreas] = useState<RankedGroupCountDto[]>([]);
  const [dailyJobs, setDailyJobs] = useState<DailyJobCount[]>([]);
  const [areaDemand, setAreaDemand] = useState<AreaDemandCount[]>([]);
  const [showDemandMap, setShowDemandMap] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();

    try {
      const [funnelRes, catsRes, areasRes, jobsByDayRes, areaDemandRes] =
        await Promise.all([
          getAdminFunnelAnalytics(),
          getAdminTopCategories(5),
          getAdminTopAreas(5),
          fetchAdminJobsByDay(supabase, 30),
          fetchAdminJobsByArea(supabase, 30),
        ]);
      setFunnel(funnelRes);
      setTopCategories(catsRes);
      setTopAreas(areasRes);
      setDailyJobs(jobsByDayRes);
      setAreaDemand(areaDemandRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load analytics data from the Engine API."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const demandAreas = useMemo<GeoArea[]>(
    () =>
      areaDemand.map((a) => ({
        id: a.area_id,
        name: a.area_name,
        lat: a.lat,
        lng: a.lng,
      })),
    [areaDemand]
  );

  const demandCircles = useMemo<MapDemandCircle[]>(() => {
    const out: MapDemandCircle[] = [];
    for (const item of areaDemand) {
      if (typeof item.lat === "number" && typeof item.lng === "number") {
        out.push({
          areaId: item.area_id,
          name: item.area_name,
          lat: item.lat,
          lng: item.lng,
          jobCount: item.job_count,
        });
      }
    }
    return out;
  }, [areaDemand]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAnalytics();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAnalytics]);

  const dailyChartData = dailyJobs.map((d) => ({
    label: d.day.slice(8),
    fullLabel: d.day,
    value: d.job_count,
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Analytics"
        titleKey="admin.analytics.title"
        description="Platform KPIs, user and revenue growth, conversion funnel, category rankings, and geographic job demand."
        descriptionKey="admin.analytics.description"
        primaryAction={{
          label: "Platform insights",
          labelKey: "admin.insights.title",
          href: "/admin/insights",
          icon: <LineChart className="h-4 w-4" aria-hidden="true" />,
        }}
      />

      <AdminAnalyticsSection variant="analytics" />

      {error && (
        <ErrorState
          message={error}
          onRetry={() => void loadAnalytics()}
          showWakingHint
        />
      )}

      {loading && !funnel ? (
        <SkeletonPage />
      ) : (
        <>
          <Card className="space-y-4">
            <CardHeader
              title="Job conversion funnel"
              description="Progression from job creation to offers, assignment, and completion"
            />
            {funnel && (
              <HorizontalBarChart
                items={[
                  { id: "posted", label: "Jobs posted", value: funnel.posted },
                  {
                    id: "offers",
                    label: "Received offers",
                    value: funnel.receivedOffers,
                  },
                  {
                    id: "assigned",
                    label: "Assigned to professional",
                    value: funnel.assigned,
                  },
                  {
                    id: "completed",
                    label: "Completed",
                    value: funnel.completed,
                  },
                ]}
              />
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="space-y-4">
              <CardHeader title="Top 5 service categories" />
              {topCategories.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No category data.
                </p>
              ) : (
                <HorizontalBarChart
                  unitLabel="jobs"
                  items={topCategories.map((c) => ({
                    id: c.id,
                    label: c.name,
                    value: c.jobCount,
                  }))}
                />
              )}
            </Card>

            <Card className="space-y-4">
              <CardHeader title="Top 5 service areas" />
              {topAreas.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No area data.
                </p>
              ) : (
                <HorizontalBarChart
                  unitLabel="jobs"
                  items={topAreas.map((a) => ({
                    id: a.id,
                    label: a.name,
                    value: a.jobCount,
                  }))}
                />
              )}
            </Card>
          </div>

          <Card className="space-y-4">
            <CardHeader
              title="Jobs per day (last 30 days)"
              description="Daily job volume across all categories"
            />
            {dailyChartData.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                No daily data available.
              </p>
            ) : (
              <BarChart
                data={dailyChartData}
                ariaLabel="Jobs created per day over the last 30 days"
                valueLabel="Jobs"
              />
            )}
          </Card>

          <Card className="space-y-4">
            <CardHeader
              title="Demand by area"
              description="Jobs created per service area over the last 30 days"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowDemandMap((prev) => !prev)}
                  icon={<MapPin className="h-4 w-4" aria-hidden="true" />}
                >
                  {showDemandMap ? "Hide map" : "Show on map"}
                </Button>
              }
            />

            {showDemandMap && (
              <DynamicMapPicker
                mode="view"
                areas={demandAreas}
                demandCircles={demandCircles}
                heightClassName="h-80"
              />
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]">
                  <tr>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-[13px] font-medium text-[var(--text-muted)]"
                    >
                      Service area
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right text-[13px] font-medium text-[var(--text-muted)]"
                    >
                      Jobs (last 30 days)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {areaDemand.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        className="px-4 py-6 text-center text-sm text-[var(--text-muted)]"
                      >
                        No area demand records available.
                      </td>
                    </tr>
                  ) : (
                    areaDemand.map((row) => (
                      <tr
                        key={row.area_id}
                        className="h-11 hover:bg-[var(--surface-muted)]/60"
                      >
                        <td className="px-4 py-2 font-medium text-[var(--text)]">
                          {row.area_name}
                        </td>
                        <td className="px-4 py-2 text-right font-medium tabular-nums text-[var(--text)]">
                          {row.job_count}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
