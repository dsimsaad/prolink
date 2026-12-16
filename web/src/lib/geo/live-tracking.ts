"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import { ensureRealtimeAuth } from "@/lib/chat/realtime";
import {
  downsampleRouteCoordinates,
  estimateEtaMinutesFromMeters,
  type LiveTrackingState,
} from "@/lib/geo/routing";

export const TRACKING_EVENT_UPDATE = "location_update";
export const TRACKING_EVENT_STOP = "tracking_stopped";
export const TRACKING_EVENT_REQUEST_STATE = "request_state";

function isMissingTrackingSchemaError(err: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

function parseCoordArray(raw: unknown): [number, number][] {
  if (!Array.isArray(raw)) return [];
  const out: [number, number][] = [];
  for (const item of raw) {
    if (
      Array.isArray(item) &&
      item.length >= 2 &&
      Number.isFinite(Number(item[0])) &&
      Number.isFinite(Number(item[1]))
    ) {
      out.push([Number(item[0]), Number(item[1])]);
    }
  }
  return out;
}

export function mapTrackingRowToState(
  row: Record<string, unknown>
): LiveTrackingState | null {
  const jobId = typeof row.job_id === "string" ? row.job_id : "";
  const startLat = Number(row.start_lat);
  const startLng = Number(row.start_lng);
  const currentLat = Number(row.current_lat);
  const currentLng = Number(row.current_lng);
  if (
    !jobId ||
    !Number.isFinite(startLat) ||
    !Number.isFinite(startLng) ||
    !Number.isFinite(currentLat) ||
    !Number.isFinite(currentLng)
  ) {
    return null;
  }

  const traveled = Math.max(0, Math.round(Number(row.distance_traveled_m ?? 0)));
  const remaining = Math.max(
    0,
    Math.round(Number(row.distance_remaining_m ?? 0))
  );
  const total = Math.max(traveled + remaining, 1);
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((traveled / total) * 100))
  );
  const etaMinutes =
    row.eta_minutes !== null && row.eta_minutes !== undefined
      ? Math.max(0, Math.round(Number(row.eta_minutes)))
      : estimateEtaMinutesFromMeters(remaining);

  return {
    jobId,
    isActive: Boolean(row.is_active),
    start: { lat: startLat, lng: startLng },
    current: { lat: currentLat, lng: currentLng },
    heading:
      row.heading !== null && row.heading !== undefined
        ? Number(row.heading)
        : null,
    distanceTraveledMeters: traveled,
    distanceRemainingMeters: remaining,
    totalRouteMeters: total,
    etaMinutes,
    progressPercent,
    trail: parseCoordArray(row.trail),
    routeCoordinates: parseCoordArray(row.route_geometry),
    updatedAt:
      typeof row.updated_at === "string"
        ? row.updated_at
        : new Date().toISOString(),
  };
}

export function createJobTrackingChannel(
  supabase: SupabaseClient,
  jobId: string
): RealtimeChannel {
  return supabase.channel(`job-tracking:${jobId}`, {
    config: {
      broadcast: { self: false, ack: false },
    },
  });
}

export async function subscribeTrackingChannel(
  supabase: SupabaseClient,
  channel: RealtimeChannel
): Promise<void> {
  await ensureRealtimeAuth(supabase).catch(() => null);
  channel.subscribe();
}

export async function fetchPersistedJobTracking(
  jobId: string
): Promise<LiveTrackingState | null> {
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("job_live_tracking")
      .select(
        "job_id, professional_id, start_lat, start_lng, current_lat, current_lng, heading, distance_traveled_m, distance_remaining_m, eta_minutes, trail, route_geometry, is_active, updated_at"
      )
      .eq("job_id", jobId)
      .maybeSingle();

    if (error) {
      if (isMissingTrackingSchemaError(error)) return null;
      return null;
    }
    if (!data) return null;
    return mapTrackingRowToState(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function persistJobLiveLocation(
  state: LiveTrackingState
): Promise<void> {
  try {
    const supabase = createClient();
    const compactRoute = downsampleRouteCoordinates(state.routeCoordinates, 160);
    const { error } = await supabase.rpc("upsert_job_live_location", {
      p_job_id: state.jobId,
      p_lat: state.current.lat,
      p_lng: state.current.lng,
      p_heading: state.heading,
      p_speed_mps: null,
      p_accuracy_m: null,
      p_distance_traveled_m: Math.max(0, Math.round(state.distanceTraveledMeters)),
      p_distance_remaining_m: Math.max(0, Math.round(state.distanceRemainingMeters)),
      p_eta_minutes: Math.max(0, Math.round(state.etaMinutes)),
      p_trail: state.trail,
      p_route_geometry: compactRoute.length >= 2 ? compactRoute : null,
    });
    if (error && !isMissingTrackingSchemaError(error)) {
      // Non-blocking: realtime broadcast continues even if DB write fails
    }
  } catch {
    // Ignore transient persistence errors
  }
}

export async function stopPersistedJobTracking(jobId: string): Promise<void> {
  try {
    const supabase = createClient();
    const { error } = await supabase.rpc("stop_job_live_tracking", {
      p_job_id: jobId,
    });
    if (error && !isMissingTrackingSchemaError(error)) {
      // Ignore non-fatal errors on stop
    }
  } catch {
    // Ignore
  }
}

export function compactTrackingStateForBroadcast(
  state: LiveTrackingState
): LiveTrackingState {
  return {
    ...state,
    routeCoordinates: downsampleRouteCoordinates(state.routeCoordinates, 160),
    trail:
      state.trail.length > 200
        ? [state.trail[0], ...state.trail.slice(-199)]
        : state.trail,
  };
}
