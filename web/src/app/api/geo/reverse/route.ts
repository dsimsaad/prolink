import { NextRequest, NextResponse } from "next/server";
import { resolveNearestLahorePlace } from "@/lib/geo/lahore-places";

interface NominatimReverseResponse {
  name?: string;
  display_name?: string;
  address?: {
    neighbourhood?: string;
    suburb?: string;
    quarter?: string;
    road?: string;
    city_district?: string;
    city?: string;
    town?: string;
  };
}

export async function GET(request: NextRequest) {
  const lat = Number(request.nextUrl.searchParams.get("lat"));
  const lng = Number(request.nextUrl.searchParams.get("lng"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json(
      { error: "Valid lat and lng query parameters are required." },
      { status: 400 }
    );
  }

  const fallbackLabel = resolveNearestLahorePlace(lat, lng);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("zoom", "16");
    url.searchParams.set("lat", String(lat));
    url.searchParams.set("lon", String(lng));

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
      const data = (await res.json()) as NominatimReverseResponse;
      const addr = data.address ?? {};
      const areaPart =
        addr.neighbourhood ||
        addr.suburb ||
        addr.quarter ||
        data.name ||
        addr.road;
      const cityPart = addr.city || addr.town || addr.city_district;

      if (areaPart && areaPart.trim().length > 0) {
        const cleanArea = areaPart.trim();
        const label =
          cityPart &&
          cityPart.trim().toLowerCase() !== cleanArea.toLowerCase()
            ? `${cleanArea}, ${cityPart.trim()}`
            : cleanArea;
        return NextResponse.json({ label });
      }
    }
  } catch {
    // Fall back gracefully to nearest Lahore place
  }

  return NextResponse.json({ label: fallbackLabel });
}
