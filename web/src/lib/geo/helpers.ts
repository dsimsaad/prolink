import { createClient } from "@/utils/supabase/client";

export interface GeoArea {
  id: number;
  name: string;
  lat?: number | null;
  lng?: number | null;
}

export interface ServiceAreaBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  label: string;
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface JobLocationRecord {
  job_id: string;
  lat: number;
  lng: number;
  address_note: string | null;
}

export interface ProfessionalLocationRecord {
  profile_id: string;
  lat: number;
  lng: number;
  base_area_id: number;
  travel_minutes: number;
}

export interface MapOpportunityMarker {
  id: string;
  title: string;
  categoryName: string;
  urgency: "normal" | "urgent";
  lat: number;
  lng: number;
  href: string;
}

export interface MapCoverageCircle {
  areaId: number;
  name: string;
  lat: number;
  lng: number;
  minutes: number;
}

export interface MapDemandCircle {
  areaId: number;
  name: string;
  lat: number;
  lng: number;
  jobCount: number;
}

export type SegmentColorTone =
  | "brand"
  | "secondary"
  | "accent"
  | "neutral"
  | "insufficient";

export interface MapSegmentCircle {
  areaId: number;
  name: string;
  lat: number;
  lng: number;
  segmentLabel: string;
  tone: SegmentColorTone;
  jobCount: number;
  jobsPerWeek: number;
  insufficientData: boolean;
}

export const DEFAULT_TILE_URL =
  "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export const DEFAULT_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

const EARTH_RADIUS_KM = 6371.0;

export function getMapTileUrl(): string {
  const configured = process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_TILE_URL;
}

export function getMapAttribution(): string {
  const configured = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION?.trim();
  return configured && configured.length > 0
    ? configured
    : DEFAULT_TILE_ATTRIBUTION;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const a =
    sinLat * sinLat + Math.cos(rLat1) * Math.cos(rLat2) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, a));
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamped));
}

export function isInsideServiceArea(
  lat: number,
  lng: number,
  bounds: ServiceAreaBounds
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }
  return (
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

// Client-side nearest centroid preview only; the server snap via snap_to_area is authoritative.
export function findNearestAreaPreview(
  lat: number,
  lng: number,
  areas: GeoArea[]
): GeoArea | null {
  let bestArea: GeoArea | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const area of areas) {
    if (
      area.lat === null ||
      area.lat === undefined ||
      area.lng === null ||
      area.lng === undefined
    ) {
      continue;
    }
    const dist = haversineKm(lat, lng, area.lat, area.lng);
    if (
      dist < bestDist ||
      (dist === bestDist && bestArea !== null && area.id < bestArea.id)
    ) {
      bestDist = dist;
      bestArea = area;
    }
  }

  return bestArea;
}

export function computeFallbackBounds(areas: GeoArea[]): ServiceAreaBounds {
  const withCoords = areas.filter(
    (a): a is GeoArea & { lat: number; lng: number } =>
      typeof a.lat === "number" && typeof a.lng === "number"
  );

  if (withCoords.length === 0) {
    return {
      minLat: 31.41,
      maxLat: 31.60,
      minLng: 74.27,
      maxLng: 74.42,
      label: "Service area",
    };
  }

  let minLat = Number.POSITIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;
  let minLng = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;

  for (const area of withCoords) {
    if (area.lat < minLat) minLat = area.lat;
    if (area.lat > maxLat) maxLat = area.lat;
    if (area.lng < minLng) minLng = area.lng;
    if (area.lng > maxLng) maxLng = area.lng;
  }

  return {
    minLat: minLat - 0.04,
    maxLat: maxLat + 0.04,
    minLng: minLng - 0.04,
    maxLng: maxLng + 0.04,
    label: "Service area",
  };
}

export function boundsCenter(bounds: ServiceAreaBounds): LatLngPoint {
  return {
    lat: (bounds.minLat + bounds.maxLat) / 2,
    lng: (bounds.minLng + bounds.maxLng) / 2,
  };
}

export async function fetchServiceAreaBounds(
  areas: GeoArea[]
): Promise<ServiceAreaBounds> {
  const fallback = computeFallbackBounds(areas);
  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("service_area")
      .select("min_lat, max_lat, min_lng, max_lng, label")
      .eq("id", true)
      .maybeSingle();

    if (error || !data) {
      return fallback;
    }

    const minLat = Number(data.min_lat);
    const maxLat = Number(data.max_lat);
    const minLng = Number(data.min_lng);
    const maxLng = Number(data.max_lng);
    if (
      !Number.isFinite(minLat) ||
      !Number.isFinite(maxLat) ||
      !Number.isFinite(minLng) ||
      !Number.isFinite(maxLng)
    ) {
      return fallback;
    }

    return {
      minLat,
      maxLat,
      minLng,
      maxLng,
      label: data.label ? String(data.label) : "Service area",
    };
  } catch {
    return fallback;
  }
}

export function stripControlChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      out += raw[i];
    }
  }
  return out;
}
