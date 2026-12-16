import {
  haversineKm,
  type GeoArea,
  type LatLngPoint,
} from "@/lib/geo/helpers";

export interface RouteStep {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  maneuverModifier?: string;
  location: [number, number];
}

export interface ComputedRoute {
  source: "osrm" | "fallback";
  coordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
}

export interface LiveTrackingState {
  jobId: string;
  isActive: boolean;
  start: LatLngPoint;
  current: LatLngPoint;
  heading: number | null;
  distanceTraveledMeters: number;
  distanceRemainingMeters: number;
  totalRouteMeters: number;
  etaMinutes: number;
  progressPercent: number;
  trail: [number, number][];
  routeCoordinates: [number, number][];
  updatedAt: string;
}

export function buildClientFallbackRoute(
  from: LatLngPoint,
  to: LatLngPoint
): ComputedRoute {
  const straightKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const distanceMeters = Math.max(0, Math.round(straightKm * 1280));
  const durationSeconds = Math.max(
    60,
    Math.round(((straightKm * 1.28) / 28) * 3600)
  );
  const segments = 11;
  const coordinates: [number, number][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    coordinates.push([
      Number((from.lat + (to.lat - from.lat) * t).toFixed(6)),
      Number((from.lng + (to.lng - from.lng) * t).toFixed(6)),
    ]);
  }
  return {
    source: "fallback",
    coordinates,
    distanceMeters,
    durationSeconds,
    steps: [
      {
        instruction: "Head toward the job location",
        roadName: "",
        distanceMeters,
        durationSeconds,
        maneuverType: "depart",
        location: [from.lat, from.lng],
      },
      {
        instruction: "Arrive at destination",
        roadName: "",
        distanceMeters: 0,
        durationSeconds: 0,
        maneuverType: "arrive",
        location: [to.lat, to.lng],
      },
    ],
  };
}

export async function fetchRoadRoute(
  from: LatLngPoint,
  to: LatLngPoint,
  signal?: AbortSignal
): Promise<ComputedRoute> {
  try {
    const params = new URLSearchParams({
      fromLat: String(from.lat),
      fromLng: String(from.lng),
      toLat: String(to.lat),
      toLng: String(to.lng),
    });
    const res = await fetch(`/api/geo/route?${params.toString()}`, {
      signal,
      cache: "no-store",
    });
    if (!res.ok) {
      return buildClientFallbackRoute(from, to);
    }
    const data = (await res.json()) as Partial<ComputedRoute>;
    if (
      !Array.isArray(data.coordinates) ||
      data.coordinates.length < 2
    ) {
      return buildClientFallbackRoute(from, to);
    }
    return {
      source: data.source === "osrm" ? "osrm" : "fallback",
      coordinates: data.coordinates,
      distanceMeters: Math.max(0, Math.round(Number(data.distanceMeters ?? 0))),
      durationSeconds: Math.max(0, Math.round(Number(data.durationSeconds ?? 0))),
      steps: Array.isArray(data.steps) ? data.steps : [],
    };
  } catch {
    return buildClientFallbackRoute(from, to);
  }
}

export function computePolylineDistanceMeters(
  coords: [number, number][]
): number {
  if (coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lat1, lng1] = coords[i - 1];
    const [lat2, lng2] = coords[i];
    total += haversineKm(lat1, lng1, lat2, lng2) * 1000;
  }
  return Math.round(total);
}

export function projectPointOntoRoute(
  point: LatLngPoint,
  route: [number, number][]
): {
  nearestIndex: number;
  distanceToRouteMeters: number;
  remainingCoordinates: [number, number][];
  remainingDistanceMeters: number;
  traveledOnRouteMeters: number;
} {
  if (route.length === 0) {
    return {
      nearestIndex: 0,
      distanceToRouteMeters: 0,
      remainingCoordinates: [[point.lat, point.lng]],
      remainingDistanceMeters: 0,
      traveledOnRouteMeters: 0,
    };
  }

  let nearestIndex = 0;
  let bestDistMeters = Number.POSITIVE_INFINITY;
  for (let i = 0; i < route.length; i++) {
    const dMeters = haversineKm(point.lat, point.lng, route[i][0], route[i][1]) * 1000;
    if (dMeters < bestDistMeters) {
      bestDistMeters = dMeters;
      nearestIndex = i;
    }
  }

  const tail = route.slice(nearestIndex + 1);
  const remainingCoordinates: [number, number][] = [
    [point.lat, point.lng],
    ...tail,
  ];
  const remainingDistanceMeters = computePolylineDistanceMeters(remainingCoordinates);
  const traveledOnRouteMeters = computePolylineDistanceMeters(
    route.slice(0, nearestIndex + 1)
  );

  return {
    nearestIndex,
    distanceToRouteMeters: Math.round(bestDistMeters),
    remainingCoordinates,
    remainingDistanceMeters,
    traveledOnRouteMeters,
  };
}

export function appendTrailPoint(
  trail: [number, number][],
  next: LatLngPoint,
  minStepMeters = 12,
  maxPoints = 250
): [number, number][] {
  if (trail.length === 0) {
    return [[next.lat, next.lng]];
  }
  const last = trail[trail.length - 1];
  const movedMeters = haversineKm(last[0], last[1], next.lat, next.lng) * 1000;
  if (movedMeters < minStepMeters) {
    return trail;
  }
  const updated = [...trail, [next.lat, next.lng] as [number, number]];
  if (updated.length <= maxPoints) {
    return updated;
  }
  // Preserve origin point and the most recent maxPoints - 1 points
  return [updated[0], ...updated.slice(-(maxPoints - 1))];
}

export function downsampleRouteCoordinates(
  coords: [number, number][],
  maxPoints = 160
): [number, number][] {
  if (coords.length <= maxPoints) return coords;
  const result: [number, number][] = [coords[0]];
  const step = (coords.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    const idx = Math.round(i * step);
    result.push(coords[idx]);
  }
  result.push(coords[coords.length - 1]);
  return result;
}

export function computeBearingDegrees(
  from: LatLngPoint,
  to: LatLngPoint
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.round(toDeg(Math.atan2(y, x))) + 360) % 360;
}

export function estimateEtaMinutesFromMeters(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 80) return 0;
  return Math.max(1, Math.round(((distanceMeters / 1000) / 28) * 60));
}

export function formatDistanceMeters(meters: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(meters) ? meters : 0));
  if (safe < 1000) {
    return `${safe} m`;
  }
  const km = safe / 1000;
  return `${km >= 10 ? km.toFixed(0) : km.toFixed(1)} km`;
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  if (safe < 1) return "< 1 min";
  if (safe < 60) return `${safe} min`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export function resolveDestinationPoint(
  jobLocation: { lat: number; lng: number } | null | undefined,
  approxLat: number | null | undefined,
  approxLng: number | null | undefined,
  areaId: number,
  areas: GeoArea[]
): { point: LatLngPoint; isExact: boolean } | null {
  if (
    jobLocation &&
    Number.isFinite(jobLocation.lat) &&
    Number.isFinite(jobLocation.lng)
  ) {
    return {
      point: { lat: jobLocation.lat, lng: jobLocation.lng },
      isExact: true,
    };
  }
  if (
    typeof approxLat === "number" &&
    typeof approxLng === "number" &&
    Number.isFinite(approxLat) &&
    Number.isFinite(approxLng)
  ) {
    return {
      point: { lat: approxLat, lng: approxLng },
      isExact: false,
    };
  }
  const area = areas.find((a) => a.id === areaId);
  if (
    area &&
    typeof area.lat === "number" &&
    typeof area.lng === "number" &&
    Number.isFinite(area.lat) &&
    Number.isFinite(area.lng)
  ) {
    return {
      point: { lat: area.lat, lng: area.lng },
      isExact: false,
    };
  }
  return null;
}

export function resolveFallbackStartPoint(
  proLocation: LatLngPoint | null | undefined,
  destination: LatLngPoint,
  areas: GeoArea[]
): { point: LatLngPoint; isSavedBase: boolean } {
  if (
    proLocation &&
    Number.isFinite(proLocation.lat) &&
    Number.isFinite(proLocation.lng)
  ) {
    const distMeters =
      haversineKm(proLocation.lat, proLocation.lng, destination.lat, destination.lng) *
      1000;
    if (distMeters >= 150) {
      return { point: proLocation, isSavedBase: true };
    }
  }

  // Pick a distinct Lahore area 2–5 km away so a realistic road route can be previewed immediately
  let bestCandidate: GeoArea | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const area of areas) {
    if (typeof area.lat !== "number" || typeof area.lng !== "number") continue;
    const km = haversineKm(area.lat, area.lng, destination.lat, destination.lng);
    if (km < 1.2 || km > 10) continue;
    const score = Math.abs(km - 3.5);
    if (score < bestScore) {
      bestScore = score;
      bestCandidate = area;
    }
  }

  if (
    bestCandidate &&
    typeof bestCandidate.lat === "number" &&
    typeof bestCandidate.lng === "number"
  ) {
    return {
      point: { lat: bestCandidate.lat, lng: bestCandidate.lng },
      isSavedBase: false,
    };
  }

  // Fallback ~2.4 km southwest of destination within Lahore
  return {
    point: {
      lat: Number((destination.lat - 0.016).toFixed(6)),
      lng: Number((destination.lng - 0.018).toFixed(6)),
    },
    isSavedBase: false,
  };
}
