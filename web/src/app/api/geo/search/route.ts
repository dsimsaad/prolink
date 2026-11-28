import { NextRequest, NextResponse } from "next/server";
import {
  searchLocalLahorePlaces,
  type LocationSearchResult,
} from "@/lib/geo/lahore-places";

interface NominatimSearchItem {
  place_id?: number;
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: {
    neighbourhood?: string;
    suburb?: string;
    road?: string;
    city_district?: string;
    city?: string;
    town?: string;
    state?: string;
  };
}

function buildNominatimLabel(item: NominatimSearchItem): {
  label: string;
  subtitle: string;
} {
  const addr = item.address ?? {};
  const primary =
    item.name?.trim() ||
    addr.neighbourhood ||
    addr.suburb ||
    addr.road ||
    addr.city ||
    addr.town ||
    (item.display_name ? item.display_name.split(",")[0].trim() : "Location");

  const parts = [
    addr.suburb && addr.suburb !== primary ? addr.suburb : null,
    addr.city_district && addr.city_district !== primary
      ? addr.city_district
      : null,
    addr.city || addr.town || addr.state || null,
  ].filter((v): v is string => Boolean(v && v.trim()));

  const uniqueParts = Array.from(new Set(parts));
  const subtitle =
    uniqueParts.length > 0
      ? uniqueParts.slice(0, 2).join(" · ")
      : item.display_name ?? "";

  return { label: primary, subtitle };
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (query.length < 2 || query.length > 120) {
    return NextResponse.json({ results: [] });
  }

  const localResults = searchLocalLahorePlaces(query);
  const remoteResults: LocationSearchResult[] = [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);

    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "pk");
    url.searchParams.set("limit", "6");
    url.searchParams.set("viewbox", "74.10,31.70,74.55,31.30");
    url.searchParams.set("q", query);

    const res = await fetch(url.toString(), {
      headers: {
        "User-Agent": "ProLink-Lahore/1.0",
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as NominatimSearchItem[];
      if (Array.isArray(json)) {
        for (const item of json) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const { label, subtitle } = buildNominatimLabel(item);
          remoteResults.push({
            id: `osm-${item.place_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}`,
            label,
            subtitle,
            lat,
            lng,
          });
        }
      }
    }
  } catch {
    // Local Lahore gazetteer still provides instant results when offline/throttled
  }

  const combined: LocationSearchResult[] = [];
  const seenLabels = new Set<string>();

  for (const item of [...localResults, ...remoteResults]) {
    const norm = item.label.trim().toLowerCase();
    if (seenLabels.has(norm)) continue;
    seenLabels.add(norm);
    combined.push(item);
    if (combined.length >= 8) break;
  }

  return NextResponse.json({ results: combined });
}
