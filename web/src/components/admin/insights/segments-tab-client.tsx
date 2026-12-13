"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Compass, MapPin, RefreshCw } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import type { AreaSegmentsSnapshotDto } from "@/lib/admin/types";
import { AdminApiError, recomputeAdminAreaSegments } from "@/lib/api/admin";
import type { GeoArea, MapSegmentCircle, SegmentColorTone } from "@/lib/geo/helpers";
import { fetchClientAreas } from "@/lib/reference/reference-client";
import { ProvenanceBanner } from "@/components/admin/insights/provenance-banner";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { InlineAlert, WakingServerAlert } from "@/components/ui/inline-alert";
import { useToast } from "@/components/ui/toast";

const CLUSTER_TONES: SegmentColorTone[] = ["brand", "secondary", "accent", "neutral"];

const TONE_SWATCH_CLASSES: Record<SegmentColorTone, string> = {
  brand: "border-[var(--brand)] bg-[var(--brand)]/30",
  secondary: "border-[var(--secondary)] bg-[var(--secondary)]/30",
  accent: "border-[var(--accent)] bg-[var(--accent)]/30",
  neutral: "border-[var(--neutral)] bg-[var(--neutral)]/25",
  insufficient: "border-dashed border-[var(--border-strong)] bg-transparent",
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
  const [snapshot, setSnapshot] = useState<AreaSegmentsSnapshotDto | null>(null);
  const [computedAt, setComputedAt] = useState<string | null>(null);
  const [areasMeta, setAreasMeta] = useState<GeoArea[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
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

  const areaColumns: DataTableColumn<AreaRow>[] = useMemo(
    () => [
      {
        key: "area_name",
        header: "Area",
        sortable: true,
        sortValue: (row) => row.area_name,
        render: (row) => (
          <span className="font-medium text-[var(--text)]">{row.area_name}</span>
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
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text)]">
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 shrink-0 rounded-full border ${TONE_SWATCH_CLASSES[tone]}`}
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
            {row.jobs_per_week.toFixed(2)} ({row.job_count})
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
          <span className="tabular-nums text-[var(--text)]">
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
            {row.supply_to_demand_ratio.toFixed(2)} ({row.active_pros} pros)
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <WakingServerAlert visible={wakingUp} />

      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <CardHeader
          title="Area market segmentation"
          description="Clusters Lahore service areas by 90-day demand, competition, completion rate, and active professional supply."
        />
        <Button
          type="button"
          loading={recomputing}
          disabled={recomputing}
          onClick={() => void handleRecompute()}
          icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
        >
          {recomputing ? "Recomputing..." : "Recompute"}
        </Button>
      </Card>

      {error ? (
        <ErrorState
          title="Could not load area segments"
          message={error}
          onRetry={() => void loadSnapshot()}
        />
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
          <ProvenanceBanner
            source={snapshot.provenance.source}
            synthetic={snapshot.provenance.synthetic}
            detail={`Window: ${snapshot.provenance.window_days} days (${snapshot.provenance.areas_clustered} areas clustered, ${snapshot.provenance.areas_insufficient_data} insufficient data).`}
          />

          {snapshot.stability_warning && (
            <InlineAlert tone="warning" role="status" title="Cluster stability notice">
              {snapshot.stability_warning}
            </InlineAlert>
          )}

          {/* Cluster summary cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {snapshot.clusters.map((cluster) => {
              const tone = CLUSTER_TONES[cluster.cluster_id % CLUSTER_TONES.length];
              return (
                <Card key={cluster.cluster_id} className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={`h-3 w-3 shrink-0 rounded-full border ${TONE_SWATCH_CLASSES[tone]}`}
                      />
                      <h3 className="text-sm font-semibold text-[var(--text)]">
                        {cluster.label}
                      </h3>
                    </div>
                    <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[var(--text)]">
                      {cluster.area_count}{" "}
                      {cluster.area_count === 1 ? "area" : "areas"}
                    </span>
                  </div>

                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">Avg demand</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {cluster.mean_jobs_per_week.toFixed(1)}/wk
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Completion</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {(cluster.mean_completion_rate * 100).toFixed(0)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Supply ratio</dt>
                      <dd className="font-semibold tabular-nums text-[var(--text)]">
                        {cluster.mean_supply_to_demand_ratio.toFixed(2)}
                      </dd>
                    </div>
                  </dl>

                  <p className="rounded-[var(--radius-control)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs text-[var(--text)]">
                    <span className="font-medium text-[var(--text-muted)]">
                      Suggested focus:{" "}
                    </span>
                    {cluster.suggested_focus}
                  </p>
                </Card>
              );
            })}
          </div>

          {/* Map */}
          <Card className="space-y-4">
            <CardHeader
              title="Segment map"
              description="Area centers colored by market segment; dashed outline marks areas with fewer than 5 jobs."
              action={
                <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{segmentCircles.length} mapped areas</span>
                </span>
              }
            />

            <div className="flex flex-wrap gap-3 text-xs">
              {snapshot.clusters.map((cluster) => {
                const tone = CLUSTER_TONES[cluster.cluster_id % CLUSTER_TONES.length];
                return (
                  <span
                    key={cluster.cluster_id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text)]"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full border ${TONE_SWATCH_CLASSES[tone]}`}
                    />
                    <span>{cluster.label}</span>
                  </span>
                );
              })}
              {snapshot.provenance.areas_insufficient_data > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[var(--text-muted)]">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full border ${TONE_SWATCH_CLASSES.insufficient}`}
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
          </Card>

          {/* Sortable Area Table */}
          <DataTable
            columns={areaColumns}
            rows={snapshot.areas}
            getRowKey={(row) => String(row.area_id)}
            loading={loading}
            emptyState={{
              icon: <Compass className="h-6 w-6" />,
              title: "No areas in snapshot",
              description: "Click Recompute to populate area segments.",
            }}
          />

          {/* Methods Card */}
          <Card className="space-y-4">
            <CardHeader
              title="Segmentation methods and quality"
              description="K-Means (n_init=10, fixed seed) over log1p-transformed standardized area metrics."
            />
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Selected k</dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {snapshot.k}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Silhouette score</dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {snapshot.silhouette_score.toFixed(4)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Stability ARI</dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {snapshot.stability_ari.toFixed(4)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Agglomerative ARI</dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {snapshot.agglomerative_ari.toFixed(4)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Window</dt>
                <dd className="font-semibold tabular-nums text-[var(--text)]">
                  {snapshot.provenance.window_days} days
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--text-muted)]">Computed at</dt>
                <dd className="font-medium text-[var(--text)]">
                  {computedAt ? new Date(computedAt).toLocaleString() : "—"}
                </dd>
              </div>
            </dl>
          </Card>
        </>
      ) : null}
    </div>
  );
}
