"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  CheckCircle2,
  Compass,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  Radio,
  Square,
} from "lucide-react";
import type { AreaOption, JobStatus } from "@/lib/pro/types";
import type { LatLngPoint } from "@/lib/geo/helpers";
import { haversineKm } from "@/lib/geo/helpers";
import { resolveNearestLahorePlace } from "@/lib/geo/lahore-places";
import {
  appendTrailPoint,
  computeBearingDegrees,
  computePolylineDistanceMeters,
  estimateEtaMinutesFromMeters,
  fetchRoadRoute,
  formatDistanceMeters,
  formatDurationMinutes,
  projectPointOntoRoute,
  resolveFallbackStartPoint,
  type ComputedRoute,
  type LiveTrackingState,
} from "@/lib/geo/routing";
import {
  compactTrackingStateForBroadcast,
  createJobTrackingChannel,
  fetchPersistedJobTracking,
  mapTrackingRowToState,
  persistJobLiveLocation,
  stopPersistedJobTracking,
  TRACKING_EVENT_REQUEST_STATE,
  TRACKING_EVENT_STOP,
  TRACKING_EVENT_UPDATE,
} from "@/lib/geo/live-tracking";
import {
  ensureRealtimeAuth,
  subscribeRealtimeAuthRefresh,
} from "@/lib/chat/realtime";
import { createClient } from "@/utils/supabase/client";
import { DynamicRouteTrackingMap } from "@/components/map/DynamicRouteTrackingMap";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";

export interface JobRouteTrackerProps {
  role: "professional" | "customer";
  jobId: string;
  jobStatus: JobStatus;
  destination: LatLngPoint;
  destinationIsExact: boolean;
  destinationAreaName: string;
  addressNote?: string | null;
  professionalName?: string;
  initialProLocation?: LatLngPoint | null;
  areas: AreaOption[];
}

function getGeolocationErrorText(code: number): string {
  if (code === 1) {
    return "Location permission was denied. Enable GPS permission in your browser settings to share live routing.";
  }
  if (code === 2) {
    return "Your device could not determine a GPS fix right now. Check your signal or try again.";
  }
  if (code === 3) {
    return "GPS location lookup timed out. Check your signal or try again.";
  }
  return "Could not access live GPS location on this device.";
}

export function JobRouteTracker({
  role,
  jobId,
  jobStatus,
  destination,
  destinationIsExact,
  destinationAreaName,
  addressNote = null,
  professionalName = "Professional",
  initialProLocation = null,
  areas,
}: JobRouteTrackerProps) {
  const isPro = role === "professional";
  const initialStart = useMemo(
    () =>
      isPro
        ? resolveFallbackStartPoint(initialProLocation, destination, areas)
        : null,
    [isPro, initialProLocation, destination, areas]
  );

  // Route & tracking state
  const [routeLoading, setRouteLoading] = useState<boolean>(isPro);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [plannedRouteCoords, setPlannedRouteCoords] = useState<
    [number, number][]
  >([]);
  const [plannedDistanceMeters, setPlannedDistanceMeters] = useState<number>(0);
  const [plannedDurationSeconds, setPlannedDurationSeconds] =
    useState<number>(0);

  // Live movement state (shared semantics for both pro & customer)
  const [trackingState, setTrackingState] = useState<LiveTrackingState | null>(
    null
  );
  const [gpsActive, setGpsActive] = useState<boolean>(false);
  const [arrived, setArrived] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [recenterToken, setRecenterToken] = useState<number>(0);

  // Refs for realtime channel and latest mutable tracking context
  const channelRef = useRef<RealtimeChannel | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastDbPersistAtRef = useRef<number>(0);
  const lastRerouteAtRef = useRef<number>(0);
  const reroutingRef = useRef<boolean>(false);
  const hasGpsFirstFixRef = useRef<boolean>(false);

  const trackingStateRef = useRef<LiveTrackingState | null>(null);
  const fullRouteCoordsRef = useRef<[number, number][]>([]);
  const totalRouteMetersRef = useRef<number>(0);
  const startPointRef = useRef<LatLngPoint | null>(initialStart?.point ?? null);
  const trailRef = useRef<[number, number][]>([]);
  const traveledMetersRef = useRef<number>(0);
  const lastPosRef = useRef<LatLngPoint | null>(null);

  useEffect(() => {
    trackingStateRef.current = trackingState;
  }, [trackingState]);

  const broadcastState = useCallback((state: LiveTrackingState) => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({
      type: "broadcast",
      event: TRACKING_EVENT_UPDATE,
      payload: compactTrackingStateForBroadcast(state),
    });
  }, []);

  const broadcastStop = useCallback(() => {
    const ch = channelRef.current;
    if (!ch) return;
    void ch.send({
      type: "broadcast",
      event: TRACKING_EVENT_STOP,
      payload: {
        jobId,
        updatedAt: new Date().toISOString(),
      },
    });
  }, [jobId]);

  const maybePersistState = useCallback(
    (state: LiveTrackingState, force = false) => {
      const now = Date.now();
      if (!force && now - lastDbPersistAtRef.current < 4000) return;
      lastDbPersistAtRef.current = now;
      void persistJobLiveLocation(state);
    },
    []
  );

  // Initial road route fetch (professional) OR persisted + realtime subscription (customer)
  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const abortController = new AbortController();

    const channel = createJobTrackingChannel(supabase, jobId);
    channelRef.current = channel;

    if (isPro) {
      channel.on("broadcast", { event: TRACKING_EVENT_REQUEST_STATE }, () => {
        const current = trackingStateRef.current;
        if (current && current.isActive) {
          broadcastState(current);
        }
      });
    } else {
      channel.on(
        "broadcast",
        { event: TRACKING_EVENT_UPDATE },
        ({ payload }) => {
          if (!active || !payload || typeof payload !== "object") return;
          const incoming = payload as LiveTrackingState;
          if (incoming.jobId !== jobId || !incoming.current) return;
          setTrackingState(incoming);
          setArrived(incoming.distanceRemainingMeters < 80);
          if (
            Array.isArray(incoming.routeCoordinates) &&
            incoming.routeCoordinates.length >= 2
          ) {
            setPlannedRouteCoords(incoming.routeCoordinates);
          }
        }
      );

      channel.on("broadcast", { event: TRACKING_EVENT_STOP }, () => {
        if (!active) return;
        setTrackingState((prev) =>
          prev ? { ...prev, isActive: false } : prev
        );
      });

      channel.on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "job_live_tracking",
          filter: `job_id=eq.${jobId}`,
        },
        (change) => {
          if (!active || !change.new || typeof change.new !== "object") return;
          const mapped = mapTrackingRowToState(
            change.new as Record<string, unknown>
          );
          if (!mapped) return;
          setTrackingState(mapped);
          setArrived(mapped.distanceRemainingMeters < 80);
          if (mapped.routeCoordinates.length >= 2) {
            setPlannedRouteCoords(mapped.routeCoordinates);
          }
        }
      );
    }

    void ensureRealtimeAuth(supabase)
      .catch(() => null)
      .finally(() => {
        if (!active) return;
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED" && !isPro && active) {
            void channel.send({
              type: "broadcast",
              event: TRACKING_EVENT_REQUEST_STATE,
              payload: { jobId },
            });
          }
        });
      });

    const stopAuth = subscribeRealtimeAuthRefresh(supabase, () => {
      void supabase.removeChannel(channel);
    });

    if (isPro && initialStart) {
      startPointRef.current = initialStart.point;
      void fetchRoadRoute(
        initialStart.point,
        destination,
        abortController.signal
      ).then((route: ComputedRoute) => {
        if (!active) return;
        fullRouteCoordsRef.current = route.coordinates;
        totalRouteMetersRef.current =
          route.distanceMeters > 0
            ? route.distanceMeters
            : computePolylineDistanceMeters(route.coordinates);
        setPlannedRouteCoords(route.coordinates);
        setPlannedDistanceMeters(totalRouteMetersRef.current);
        setPlannedDurationSeconds(route.durationSeconds);
        setRouteLoading(false);
        setRecenterToken((n) => n + 1);
      });
    } else if (!isPro) {
      void fetchPersistedJobTracking(jobId).then(async (persisted) => {
        if (!active || !persisted) return;
        setTrackingState(persisted);
        setArrived(persisted.distanceRemainingMeters < 80);
        if (persisted.routeCoordinates.length >= 2) {
          setPlannedRouteCoords(persisted.routeCoordinates);
        } else {
          const route = await fetchRoadRoute(
            persisted.current,
            destination,
            abortController.signal
          );
          if (!active) return;
          setPlannedRouteCoords(route.coordinates);
        }
        setRecenterToken((n) => n + 1);
      });
    }

    return () => {
      active = false;
      abortController.abort();
      stopAuth();
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [isPro, jobId, destination, initialStart, broadcastState]);

  // Customer fallback: if broadcast delivered a current position without route polyline, fetch road polyline
  const customerRouteFetchRef = useRef<string>("");
  useEffect(() => {
    if (isPro || !trackingState) return;
    if (trackingState.routeCoordinates.length >= 2) return;
    const key = `${trackingState.current.lat.toFixed(4)},${trackingState.current.lng.toFixed(4)}`;
    if (customerRouteFetchRef.current === key) return;
    customerRouteFetchRef.current = key;

    const controller = new AbortController();
    void fetchRoadRoute(
      trackingState.current,
      destination,
      controller.signal
    ).then((route) => {
      setPlannedRouteCoords(route.coordinates);
    });
    return () => controller.abort();
  }, [isPro, trackingState, destination]);

  // Core position update handler for both real GPS and route simulation
  const applyPositionUpdate = useCallback(
    async (
      point: LatLngPoint,
      options: {
        isInitialFix?: boolean;
        headingOverride?: number | null;
        forcePersist?: boolean;
        allowReroute?: boolean;
      } = {}
    ) => {
      const prev = lastPosRef.current;
      const start = startPointRef.current ?? point;
      if (!startPointRef.current || options.isInitialFix) {
        startPointRef.current = start;
      }

      if (prev) {
        const stepMeters =
          haversineKm(prev.lat, prev.lng, point.lat, point.lng) * 1000;
        if (stepMeters >= 2) {
          traveledMetersRef.current += Math.round(stepMeters);
        }
      }
      lastPosRef.current = point;

      const updatedTrail = appendTrailPoint(trailRef.current, point, 10, 250);
      trailRef.current = updatedTrail;

      let activeRoute = fullRouteCoordsRef.current;
      if (options.isInitialFix || activeRoute.length < 2) {
        const fresh = await fetchRoadRoute(point, destination);
        activeRoute = fresh.coordinates;
        fullRouteCoordsRef.current = fresh.coordinates;
        totalRouteMetersRef.current =
          fresh.distanceMeters > 0
            ? fresh.distanceMeters
            : computePolylineDistanceMeters(fresh.coordinates);
        setPlannedDistanceMeters(totalRouteMetersRef.current);
        setPlannedDurationSeconds(fresh.durationSeconds);
      }

      let projected = projectPointOntoRoute(point, activeRoute);

      // Re-route cleanly if professional moved > 150m off the planned polyline
      const now = Date.now();
      if (
        options.allowReroute &&
        !reroutingRef.current &&
        projected.distanceToRouteMeters > 150 &&
        now - lastRerouteAtRef.current > 12000
      ) {
        reroutingRef.current = true;
        lastRerouteAtRef.current = now;
        try {
          const rerouted = await fetchRoadRoute(point, destination);
          if (rerouted.coordinates.length >= 2) {
            activeRoute = rerouted.coordinates;
            fullRouteCoordsRef.current = rerouted.coordinates;
            totalRouteMetersRef.current = Math.max(
              traveledMetersRef.current + rerouted.distanceMeters,
              rerouted.distanceMeters
            );
            setPlannedDistanceMeters(rerouted.distanceMeters);
            setPlannedDurationSeconds(rerouted.durationSeconds);
            projected = projectPointOntoRoute(point, activeRoute);
          }
        } finally {
          reroutingRef.current = false;
        }
      }

      const directDistMeters = Math.round(
        haversineKm(point.lat, point.lng, destination.lat, destination.lng) *
          1000
      );
      const remainingMeters =
        directDistMeters < 80
          ? directDistMeters
          : Math.max(directDistMeters, projected.remainingDistanceMeters);

      const traveledMeters = Math.max(
        traveledMetersRef.current,
        projected.traveledOnRouteMeters
      );
      traveledMetersRef.current = traveledMeters;

      const totalMeters = Math.max(
        totalRouteMetersRef.current,
        traveledMeters + remainingMeters,
        1
      );
      const progressPercent =
        directDistMeters < 80
          ? 100
          : Math.min(99, Math.max(0, Math.round((traveledMeters / totalMeters) * 100)));
      const etaMinutes = estimateEtaMinutesFromMeters(remainingMeters);
      const heading =
        options.headingOverride ??
        (prev ? computeBearingDegrees(prev, point) : null);

      const nextState: LiveTrackingState = {
        jobId,
        isActive: directDistMeters >= 80,
        start,
        current: point,
        heading,
        distanceTraveledMeters: traveledMeters,
        distanceRemainingMeters: remainingMeters,
        totalRouteMeters: totalMeters,
        etaMinutes,
        progressPercent,
        trail: updatedTrail,
        routeCoordinates: projected.remainingCoordinates,
        updatedAt: new Date().toISOString(),
      };

      setPlannedRouteCoords(projected.remainingCoordinates);
      setTrackingState(nextState);
      trackingStateRef.current = nextState;
      setArrived(directDistMeters < 80);

      broadcastState(nextState);
      maybePersistState(nextState, Boolean(options.forcePersist) || directDistMeters < 80);
    },
    [destination, jobId, broadcastState, maybePersistState]
  );

  const stopGpsTracking = useCallback(
    (persistStop = true) => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsActive(false);
      if (persistStop) {
        setTrackingState((prev) => (prev ? { ...prev, isActive: false } : prev));
        broadcastStop();
        void stopPersistedJobTracking(jobId);
      }
    },
    [broadcastStop, jobId]
  );

  // Clean up GPS watcher on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  function handleStartGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Live GPS is unavailable in this browser.");
      return;
    }

    stopGpsTracking(false);
    setGpsError(null);
    setRouteError(null);
    setArrived(false);
    hasGpsFirstFixRef.current = false;
    trailRef.current = [];
    traveledMetersRef.current = 0;
    lastPosRef.current = null;
    setGpsActive(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const point: LatLngPoint = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        const isFirst = !hasGpsFirstFixRef.current;
        if (isFirst) {
          hasGpsFirstFixRef.current = true;
          startPointRef.current = point;
          trailRef.current = [[point.lat, point.lng]];
          setRecenterToken((n) => n + 1);
        }
        const heading =
          pos.coords.heading !== null && Number.isFinite(pos.coords.heading)
            ? Math.round(pos.coords.heading)
            : null;
        void applyPositionUpdate(point, {
          isInitialFix: isFirst,
          headingOverride: heading,
          forcePersist: isFirst,
          allowReroute: true,
        });
      },
      (err) => {
        setGpsError(getGeolocationErrorText(err.code));
        stopGpsTracking(true);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 10000,
      }
    );
  }

  // Derived display values
  const isTrackingLive = isPro
    ? gpsActive
    : Boolean(trackingState?.isActive);

  const currentPoint =
    trackingState?.current ?? (isPro ? (initialStart?.point ?? null) : null);
  const startPoint =
    trackingState?.start ?? (isPro ? (initialStart?.point ?? null) : null);
  const traveledTrail = trackingState?.trail ?? [];

  const remainingDistanceMeters = trackingState
    ? trackingState.distanceRemainingMeters
    : plannedDistanceMeters;
  const traveledDistanceMeters = trackingState
    ? trackingState.distanceTraveledMeters
    : 0;
  const etaMinutes = trackingState
    ? trackingState.etaMinutes
    : Math.max(1, Math.round(plannedDurationSeconds / 60));
  const progressPercent = trackingState ? trackingState.progressPercent : 0;

  const currentNeighborhood = currentPoint
    ? resolveNearestLahorePlace(currentPoint.lat, currentPoint.lng)
    : null;

  const startNeighborhood = startPoint
    ? resolveNearestLahorePlace(startPoint.lat, startPoint.lng)
    : null;

  const destinationLabel = destinationIsExact
    ? `Job location (${destinationAreaName})`
    : `Approximate job area (${destinationAreaName})`;

  const proLabel = isPro ? "Your position" : professionalName;

  const googleDirectionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${destination.lat}&mlon=${destination.lng}#map=16/${destination.lat}/${destination.lng}`;

  return (
    <Card className="space-y-4">
      <CardHeader
        title={
          isPro
            ? "Route & live trip sharing"
            : "Live professional route & distance"
        }
        description={
          isPro
            ? initialStart?.isSavedBase
              ? `Full road route from your saved base to ${destinationAreaName}. Share live GPS so the customer sees your progress.`
              : undefined
            : arrived
              ? `${professionalName} has arrived near ${destinationAreaName}.`
              : trackingState?.isActive
                ? `${professionalName} is sharing live progress toward ${destinationAreaName}.`
                : `Track how far ${professionalName} is and where they have traveled once their trip begins.`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {arrived ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success-border)] bg-[var(--success-soft)] px-3 py-1 text-xs font-semibold text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Arrived</span>
              </span>
            ) : isTrackingLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--secondary-border)] bg-[var(--secondary-soft)] px-3 py-1 text-xs font-semibold text-[var(--secondary-ink)]">
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Live</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isPro
                    ? routeLoading
                      ? "Calculating route..."
                      : "Route ready"
                    : trackingState
                      ? "Trip paused"
                      : "Waiting for trip"}
                </span>
              </span>
            )}
          </div>
        }
      />

      {gpsError && <InlineAlert tone="warning">{gpsError}</InlineAlert>}
      {routeError && <InlineAlert tone="warning">{routeError}</InlineAlert>}

      {/* 4-stat live metrics strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-tint)] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            {isPro ? "Distance to job" : "Distance away"}
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-[var(--ink)]">
            {arrived
              ? "Arrived"
              : remainingDistanceMeters > 0
                ? formatDistanceMeters(remainingDistanceMeters)
                : routeLoading
                  ? "…"
                  : "—"}
          </p>
        </div>

        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-tint)] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Estimated arrival
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-[var(--ink)]">
            {arrived
              ? "Now"
              : remainingDistanceMeters > 0
                ? formatDurationMinutes(etaMinutes)
                : routeLoading
                  ? "…"
                  : "—"}
          </p>
        </div>

        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-tint)] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Traveled so far
          </p>
          <p className="mt-0.5 text-base font-bold tabular-nums text-[var(--success)]">
            {traveledDistanceMeters > 0
              ? formatDistanceMeters(traveledDistanceMeters)
              : "0 m"}
          </p>
        </div>

        <div className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-tint)] px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            {isPro ? "Your area" : "Current location"}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-[var(--ink)]">
            {currentNeighborhood ?? (isPro ? "Origin" : "Not started")}
          </p>
        </div>
      </div>

      {/* Trip progress bar */}
      {(isPro || trackingState) && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <span className="truncate">
              From{" "}
              <span className="font-medium text-[var(--text)]">
                {startNeighborhood ?? "Start"}
              </span>{" "}
              {currentNeighborhood &&
                startNeighborhood !== currentNeighborhood && (
                  <>
                    → currently near{" "}
                    <span className="font-medium text-[var(--secondary-ink)]">
                      {currentNeighborhood}
                    </span>{" "}
                  </>
                )}
              →{" "}
              <span className="font-medium text-[var(--text)]">
                {destinationAreaName}
              </span>
            </span>
            <span className="font-semibold tabular-nums text-[var(--primary)]">
              {progressPercent}% completed
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Trip route progress"
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
          >
            <div
              className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
              style={{ width: `${Math.max(progressPercent > 0 ? 4 : 0, progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Professional action controls */}
      {isPro && (jobStatus === "Assigned" || jobStatus === "In progress") && (
        <div className="flex flex-wrap items-center gap-2.5">
          {!gpsActive ? (
            <Button
              variant="primary"
              size="sm"
              onClick={handleStartGps}
              icon={<LocateFixed className="h-4 w-4" aria-hidden="true" />}
            >
              Start live GPS tracking
            </Button>
          ) : (
            <Button
              variant="danger-soft"
              size="sm"
              onClick={() => stopGpsTracking(true)}
              icon={<Square className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Stop GPS tracking
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRecenterToken((n) => n + 1)}
            icon={<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Recenter
          </Button>
        </div>
      )}

      {/* Customer recenter control */}
      {!isPro && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--text-muted)]">
            {trackingState
              ? `Last updated ${new Date(trackingState.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
              : `Waiting for ${professionalName} to start GPS tracking.`}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRecenterToken((n) => n + 1)}
            icon={<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            Recenter map
          </Button>
        </div>
      )}

      {/* Interactive Leaflet Map */}
      <DynamicRouteTrackingMap
        destination={destination}
        destinationLabel={destinationLabel}
        startPoint={startPoint}
        currentPosition={currentPoint}
        currentLabel={proLabel}
        routeCoordinates={plannedRouteCoords}
        traveledTrail={traveledTrail}
        isLive={isTrackingLive}
        recenterToken={recenterToken}
      />

      {/* Map Legend + Address note + External navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-4 rounded-full bg-[var(--success)]"
              aria-hidden="true"
            />
            <span>Traveled path</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-1.5 w-4 rounded-full bg-[var(--brand)]"
              aria-hidden="true"
            />
            <span>Remaining route</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--secondary)]"
              aria-hidden="true"
            />
            <span>{isPro ? "Your position" : "Professional"}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--brand)]"
              aria-hidden="true"
            />
            <span>Job location</span>
          </span>
        </div>

        {isPro && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={googleDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--text)] transition-colors hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-tint)] hover:text-[var(--primary)]"
            >
              <Navigation className="h-3 w-3" aria-hidden="true" />
              <span>Google Maps Directions</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={osmUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-semibold text-[var(--text)] transition-colors hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-tint)] hover:text-[var(--primary)]"
            >
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span>OpenStreetMap</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>

      {addressNote && (
        <p className="rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-muted)]/60 px-3 py-2 text-xs text-[var(--text)]">
          <span className="font-semibold text-[var(--text-muted)]">
            Address note:{" "}
          </span>
          {addressNote}
        </p>
      )}
    </Card>
  );
}
