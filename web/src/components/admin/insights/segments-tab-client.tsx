"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Compass,
  Layers,
  MapPin,
  RefreshCw,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { createClient } from "@/utils/supabase/client";
import type { AreaSegmentsSnapshotDto } from "@/lib/admin/types";
import { AdminApiError, recomputeAdminAreaSegments } from "@/lib/api/admin";
import type {
  GeoArea,
  MapSegmentCircle,
  SegmentColorTone,
} from "@/lib/geo/helpers";
import { fetchClientAreas } from "@/lib/reference/reference-client";
import {
  ANALYTICS_COLORS,
  AnalyticsChartCard,
  AnalyticsChartFrame,
  AnalyticsKpiCard,
  AnalyticsLegend,
  AnalyticsTooltip,
} from "@/components/analytics/analytics-primitives";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { cn } from "@/components/ui/cn";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { SkeletonCard } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

const CLUSTER_TONES: SegmentColorTone[] = [
  "brand",
  "secondary",
  "accent",
  "neutral",
];

const TONE_SWATCH_CLASSES: Record<SegmentColorTone, string> = {
  brand: "border-[var(--brand)] bg-[var(--brand)]/30",
  secondary: "border-[var(--secondary)] bg-[var(--secondary)]/30",
  accent: "border-[var(--accent)] bg-[var(--accent)]/30",
  neutral: "border-[var(--neutral)] bg-[var(--neutral)]/25",
  insufficient: "border-dashed border-[var(--border-strong)] bg-transparent",
};

const TONE_TOP_BAR_CLASSES: Record<SegmentColorTone, string> = {
  brand: "bg-[var(--brand)]",
  secondary: "bg-[var(--secondary)]",
  accent: "bg-[var(--accent)]",
  neutral: "bg-[var(--neutral)]",
  insufficient: "bg-[var(--border-strong)]",
};

const TONE_FOCUS_CLASSES: Record<SegmentColorTone, string> = {
  brand:
    "border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/55 text-[var(--brand-deep)]",
  secondary:
    "border-[var(--secondary-border)] bg-[var(--secondary-soft)]/55 text-[var(--secondary-ink)]",
  accent:
    "border-[var(--accent-border)] bg-[var(--accent-soft)]/65 text-[var(--accent-badge-fg)]",
  neutral:
    "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text)]",
  insufficient:
    "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--text-muted)]",
};

type AreaRow = AreaSegmentsSnapshotDto["areas"][number];

function toneForArea(area: AreaRow): SegmentColorTone {
  if (area.insufficient_data || area.cluster_id === null) {
    return "insufficient";
  }
  return CLUSTER_TONES[area.cluster_id % CLUSTER_TONES.length];
}

export function SegmentsTabClient() {
  const { toast } = useToast();
  const [snapshot, setSnapshot] = useState<AreaSegmentsSnapshotDto | null>(
    null
  );
  const [computedAt, setComputedAt] = useState<string | null>(null);
  const [areasMeta, setAreasMeta] = useState<GeoArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [recomputeError, setRecomputeError] = useState<string | null>(null);
  const [wakingUp, setWakingUp] = useState(false);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const [snapRes, geoAreas] = await Promise.all([
        supabase
          .from("insight_snapshots")
          .select("kind, payload, provenance, computed_at")
          .eq("kind", "area_segments")
          .maybeSingle(),
        fetchClientAreas(supabase),
      ]);

      setAreasMeta(geoAreas);

      if (snapRes.error) {
        setError(snapRes.error.message);
        setSnapshot(null);
        return;
      }

      if (!snapRes.data || !snapRes.data.payload) {
        setSnapshot(null);
        setComputedAt(null);
        return;
      }

      const payload = snapRes.data.payload as AreaSegmentsSnapshotDto;
      setSnapshot(payload);
      setComputedAt(
        snapRes.data.computed_at
          ? String(snapRes.data.computed_at)
          : payload.provenance.computed_at
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load area segments."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSnapshot();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSnapshot]);

  async function handleRecompute() {
    setRecomputing(true);
    setRecomputeError(null);
    try {
      const res = await recomputeAdminAreaSegments({ onWakingUp: setWakingUp });
      toast({
        title: "Area segments recomputed",
        description: `Identified ${res.k} segments across ${res.areasClustered} areas (silhouette ${res.silhouetteScore.toFixed(3)}).`,
        tone: "success",
      });
      await loadSnapshot();
    } catch (err) {
      const msg =
        err instanceof AdminApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "The analysis service is not available right now.";
      setRecomputeError(msg);
      toast({
        title: "Recompute failed",
        description: msg,
        tone: "error",
      });
    } finally {
      setRecomputing(false);
    }
  }

  const segmentCircles = useMemo<MapSegmentCircle[]>(() => {
    if (!snapshot) return [];
    const coordByArea = new Map<number, { lat: number; lng: number }>();
    for (const a of areasMeta) {
      if (typeof a.lat === "number" && typeof a.lng === "number") {
        coordByArea.set(a.id, { lat: a.lat, lng: a.lng });
      }
    }

    const out: MapSegmentCircle[] = [];
    for (const area of snapshot.areas) {
      const coords = coordByArea.get(area.area_id);
      if (!coords) continue;
      out.push({
        areaId: area.area_id,
        name: area.area_name,
        lat: coords.lat,
        lng: coords.lng,
        segmentLabel: area.segment_label,
        tone: toneForArea(area),
        jobCount: area.job_count,
        jobsPerWeek: area.jobs_per_week,
        insufficientData: area.insufficient_data,
      });
    }
    return out;
  }, [snapshot, areasMeta]);

  const elbowChartData = useMemo(() => {
    if (!snapshot?.elbow) return [];
    return snapshot.elbow.map((pt) => ({
      kLabel: `k=${pt.k}`,
      inertia: pt.inertia,
      silhouette: pt.silhouette,
    }));
  }, [snapshot]);

  const areaColumns: DataTableColumn<AreaRow>[] = useMemo(
    () => [
      {
        key: "area_name",
        header: "Area",
        sortable: true,
        sortValue: (row) => row.area_name,
        render: (row) => (
          <span className="font-medium text-[var(--text)]">
            {row.area_name}
          </span>
        ),
      },
      {
        key: "segment_label",
        header: "Segment",
        sortable: true,
        sortValue: (row) => row.segment_label,
        render: (row) => {
          const tone = toneForArea(row);
          return (
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/50 px-2.5 py-1 text-xs font-medium text-[var(--text)]">
              <span
                aria-hidden="true"
                className={cn(
                  "h-2.5 w-2.5 shrink-0 rounded-full border",
                  TONE_SWATCH_CLASSES[tone]
                )}
              />
              <span>{row.segment_label}</span>
            </span>
          );
        },
      },
      {
        key: "jobs_per_week",
        header: "Jobs / week",
        align: "right",
        sortable: true,
        sortValue: (row) => row.jobs_per_week,
        render: (row) => (
          <span className="tabular-nums text-[var(--text)]">
            {row.jobs_per_week.toFixed(2)}{" "}
            <span className="text-xs text-[var(--text-muted)]">
              ({row.job_count})
            </span>
          </span>
        ),
      },
      {
        key: "completion_rate",
        header: "Completion rate",
        align: "right",
        sortable: true,
        sortValue: (row) => row.completion_rate,
        render: (row) => (
          <span className="font-medium tabular-nums text-[var(--text)]">
            {(row.completion_rate * 100).toFixed(1)}%
          </span>
        ),
      },
      {
        key: "supply_to_demand_ratio",
        header: "Supply ratio",
        align: "right",
        sortable: true,
        sortValue: (row) => row.supply_to_demand_ratio,
        render: (row) => (
          <span className="tabular-nums text-[var(--text)]">
            {row.supply_to_demand_ratio.toFixed(2)}{" "}
            <span className="text-xs text-[var(--text-muted)]">
              ({row.active_pros} pros)
            </span>
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <WakingServerAlert visible={wakingUp} />

      <Card className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <CardHeader
              title="Area market segmentation"
              className="border-b-0 pb-0"
            />
            {computedAt && (
              <p className="text-xs tabular-nums text-[var(--text-muted)]">
                Last computed {new Date(computedAt).toLocaleString()}
              </p>
            )}
          </div>
          <Button
            type="button"
            loading={recomputing}
            disabled={recomputing}
            onClick={() => void handleRecompute()}
            icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
          >
            {recomputing ? "Recomputing..." : "Recompute"}
          </Button>
        </div>

        {recomputeError && (
          <InlineAlert
            tone="danger"
            title="Recompute failed"
            action={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={recomputing}
                disabled={recomputing}
                onClick={() => void handleRecompute()}
              >
                Retry recompute
              </Button>
            }
          >
            {recomputeError}
          </InlineAlert>
        )}
      </Card>

      {error ? (
        <ErrorState
          title="Could not load area segments"
          message={error}
          onRetry={() => void loadSnapshot()}
        />
      ) : loading && !snapshot ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : !loading && !snapshot ? (
        <Card>
          <EmptyState
            icon={<Compass className="h-6 w-6" />}
            title="No segment snapshot stored yet"
            description="Click Recompute to aggregate the last 90 days of area activity and cluster service areas."
          />
        </Card>
      ) : snapshot ? (
        <>
          {/* Segmentation Quality KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <AnalyticsKpiCard
              label="Market segments"
              value={snapshot.k}
              subtitle="K-Means clusters"
              icon={<Layers className="h-5 w-5" />}
              accent="emerald"
            />
            <AnalyticsKpiCard
              label="Clustered areas"
              value={`${snapshot.provenance.areas_clustered} / ${snapshot.provenance.areas_total}`}
              subtitle={`${snapshot.provenance.areas_insufficient_data} low-volume`}
              icon={<MapPin className="h-5 w-5" />}
              accent="sky"
            />
            <AnalyticsKpiCard
              label="Silhouette score"
              value={snapshot.silhouette_score.toFixed(3)}
              subtitle="Cluster separation"
              icon={<Activity className="h-5 w-5" />}
              accent="teal"
            />
            <AnalyticsKpiCard
              label="Stability ARI"
              value={snapshot.stability_ari.toFixed(3)}
              subtitle="Subsample consistency"
              icon={<CheckCircle2 className="h-5 w-5" />}
              accent="amber"
            />
          </div>

          {snapshot.stability_warning && (
            <InlineAlert
              tone="warning"
              role="status"
              title="Cluster stability notice"
            >
              {snapshot.stability_warning}
            </InlineAlert>
          )}

          {/* Cluster Summary Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {snapshot.clusters.map((cluster) => {
              const tone =
                CLUSTER_TONES[cluster.cluster_id % CLUSTER_TONES.length];
              return (
                <Card
                  key={cluster.cluster_id}
                  padding="none"
                  className="overflow-hidden"
                >
                  <div
                    aria-hidden="true"
                    className={cn("h-1.5 w-full", TONE_TOP_BAR_CLASSES[tone])}
                  />
                  <div className="space-y-4 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "h-3 w-3 shrink-0 rounded-full border",
                            TONE_SWATCH_CLASSES[tone]
                          )}
                        />
                        <h3 className="text-sm font-semibold text-[var(--text)]">
                          {cluster.label}
                        </h3>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--text)]">
                        {cluster.area_count}{" "}
                        {cluster.area_count === 1 ? "area" : "areas"}
                      </span>
                    </div>

                    <dl className="grid grid-cols-3 gap-2">
                      <div className="rounded-[var(--radius-control)] bg-[var(--surface-muted)]/55 px-2.5 py-2">
                        <dt className="text-[11px] text-[var(--text-muted)]">
                          Avg demand
                        </dt>
                        <dd className="mt-0.5 text-sm font-bold tabular-nums text-[var(--text)]">
                          {cluster.mean_jobs_per_week.toFixed(1)}/wk
                        </dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--surface-muted)]/55 px-2.5 py-2">
                        <dt className="text-[11px] text-[var(--text-muted)]">
                          Completion
                        </dt>
                        <dd className="mt-0.5 text-sm font-bold tabular-nums text-[var(--text)]">
                          {(cluster.mean_completion_rate * 100).toFixed(0)}%
                        </dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--surface-muted)]/55 px-2.5 py-2">
                        <dt className="text-[11px] text-[var(--text-muted)]">
                          Supply ratio
                        </dt>
                        <dd className="mt-0.5 text-sm font-bold tabular-nums text-[var(--text)]">
                          {cluster.mean_supply_to_demand_ratio.toFixed(2)}
                        </dd>
                      </div>
                    </dl>

                    <div
                      className={cn(
                        "rounded-[var(--radius-control)] border px-3 py-2 text-xs",
                        TONE_FOCUS_CLASSES[tone]
                      )}
                    >
                      <span className="font-semibold">Suggested focus: </span>
                      <span>{cluster.suggested_focus}</span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Segment Map */}
          <AnalyticsChartCard
            title="Segment map"
            subtitle="Area centers colored by market segment; dashed outline marks areas with fewer than 5 jobs."
            headerRight={
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-1 text-xs font-medium tabular-nums text-[var(--text-muted)]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{segmentCircles.length} mapped areas</span>
              </span>
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                {snapshot.clusters.map((cluster) => {
                  const tone =
                    CLUSTER_TONES[cluster.cluster_id % CLUSTER_TONES.length];
                  return (
                    <span
                      key={cluster.cluster_id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-medium text-[var(--text)]"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2.5 w-2.5 rounded-full border",
                          TONE_SWATCH_CLASSES[tone]
                        )}
                      />
                      <span>{cluster.label}</span>
                    </span>
                  );
                })}
                {snapshot.provenance.areas_insufficient_data > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[var(--text-muted)]">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-2.5 w-2.5 rounded-full border",
                        TONE_SWATCH_CLASSES.insufficient
                      )}
                    />
                    <span>Insufficient data (&lt; 5 jobs)</span>
                  </span>
                )}
              </div>

              {segmentCircles.length > 0 ? (
                <DynamicMapPicker
                  mode="view"
                  areas={areasMeta}
                  segmentCircles={segmentCircles}
                  heightClassName="h-80"
                />
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  Area coordinates are unavailable for the current snapshot.
                </p>
              )}
            </div>
          </AnalyticsChartCard>

          {/* Sortable Area Table */}
          <DataTable
            columns={areaColumns}
            rows={snapshot.areas}
            getRowKey={(row) => String(row.area_id)}
            loading={loading}
            renderMobileCard={(row) => {
              const tone = toneForArea(row);
              return (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text)]">
                      {row.area_name}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/50 px-2.5 py-0.5 text-xs font-medium text-[var(--text)]">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2 w-2 rounded-full border",
                          TONE_SWATCH_CLASSES[tone]
                        )}
                      />
                      <span>{row.segment_label}</span>
                    </span>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] bg-[var(--surface-muted)]/45 px-2.5 py-2 text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">Jobs/wk</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {row.jobs_per_week.toFixed(2)} ({row.job_count})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Completion</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {(row.completion_rate * 100).toFixed(1)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Supply</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {row.supply_to_demand_ratio.toFixed(2)} ({row.active_pros})
                      </dd>
                    </div>
                  </dl>
                </div>
              );
            }}
            emptyState={{
              icon: <Compass className="h-6 w-6" />,
              title: "No areas in snapshot",
              description: "Click Recompute to populate area segments.",
            }}
          />

          {/* Methods & Elbow Validation */}
          <AnalyticsChartCard
            title="Segmentation methods & cluster validation"
            subtitle="K-Means (n_init=10, fixed seed) over log1p-transformed standardized area metrics."
            headerRight={
              elbowChartData.length > 0 ? (
                <AnalyticsLegend
                  items={[
                    {
                      label: "Inertia",
                      color: ANALYTICS_COLORS.sky,
                      shape: "square",
                    },
                    {
                      label: "Silhouette score",
                      color: ANALYTICS_COLORS.primary,
                      shape: "circle",
                    },
                  ]}
                />
              ) : undefined
            }
          >
            <div className="space-y-5">
              {elbowChartData.length > 0 && (
                <AnalyticsChartFrame height={220}>
                  <ComposedChart
                    data={elbowChartData}
                    margin={{ top: 10, right: 8, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke={ANALYTICS_COLORS.grid}
                    />
                    <XAxis
                      dataKey="kLabel"
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="inertia"
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                      width={40}
                    />
                    <YAxis
                      yAxisId="silhouette"
                      orientation="right"
                      domain={[0, 1]}
                      tick={{ fontSize: 12, fill: ANALYTICS_COLORS.axis }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <Tooltip
                      cursor={{
                        fill: ANALYTICS_COLORS.hoverFill,
                        opacity: 0.6,
                      }}
                      content={
                        <AnalyticsTooltip
                          valueFormatter={(val, key) =>
                            key === "silhouette"
                              ? val.toFixed(4)
                              : val.toFixed(2)
                          }
                        />
                      }
                    />
                    <Bar
                      yAxisId="inertia"
                      dataKey="inertia"
                      name="Inertia"
                      fill={ANALYTICS_COLORS.sky}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={36}
                    />
                    <Line
                      yAxisId="silhouette"
                      type="monotone"
                      dataKey="silhouette"
                      name="Silhouette score"
                      stroke={ANALYTICS_COLORS.primary}
                      strokeWidth={2.5}
                      dot={{
                        r: 4,
                        fill: "var(--surface-white)",
                        stroke: ANALYTICS_COLORS.primary,
                        strokeWidth: 2,
                      }}
                      activeDot={{ r: 5, fill: ANALYTICS_COLORS.primary }}
                    />
                  </ComposedChart>
                </AnalyticsChartFrame>
              )}

              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Agglomerative ARI
                  </dt>
                  <dd className="mt-1 font-semibold tabular-nums text-[var(--text)]">
                    {snapshot.agglomerative_ari.toFixed(4)}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Window
                  </dt>
                  <dd className="mt-1 font-semibold tabular-nums text-[var(--text)]">
                    {snapshot.provenance.window_days} days
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    scikit-learn
                  </dt>
                  <dd className="mt-1 font-semibold tabular-nums text-[var(--text)]">
                    {snapshot.provenance.scikit_learn_version}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/35 px-3.5 py-2.5">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                    Computed at
                  </dt>
                  <dd className="mt-1 truncate font-medium text-[var(--text)]">
                    {computedAt ? new Date(computedAt).toLocaleString() : "—"}
                  </dd>
                </div>
              </dl>
            </div>
          </AnalyticsChartCard>
        </>
      ) : null}
    </div>
  );
}
