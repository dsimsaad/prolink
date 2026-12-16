import { NextRequest, NextResponse } from "next/server";
import { haversineKm } from "@/lib/geo/helpers";

export interface RouteStepResponse {
  instruction: string;
  roadName: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType: string;
  maneuverModifier?: string;
  location: [number, number];
}

interface OsrmManeuver {
  type?: string;
  modifier?: string;
  location?: [number, number];
  exit?: number;
}

interface OsrmStep {
  name?: string;
  ref?: string;
  distance?: number;
  duration?: number;
  maneuver?: OsrmManeuver;
}

interface OsrmRoute {
  distance?: number;
  duration?: number;
  geometry?: {
    type?: string;
    coordinates?: Array<[number, number]>;
  };
  legs?: Array<{
    steps?: OsrmStep[];
  }>;
}

interface OsrmResponse {
  code?: string;
  routes?: OsrmRoute[];
}

function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function formatModifier(modifier?: string): string {
  switch (modifier) {
    case "left":
      return "left";
    case "right":
      return "right";
    case "slight left":
      return "slight left";
    case "slight right":
      return "slight right";
    case "sharp left":
      return "sharp left";
    case "sharp right":
      return "sharp right";
    case "uturn":
      return "U-turn";
    case "straight":
      return "straight";
    default:
      return "";
  }
}

function formatStepInstruction(step: OsrmStep): string {
  const type = step.maneuver?.type ?? "continue";
  const mod = formatModifier(step.maneuver?.modifier);
  const road = (step.name || step.ref || "").trim();
  const onto = road ? ` onto ${road}` : "";

  switch (type) {
    case "depart":
      return road ? `Head out on ${road}` : "Start route";
    case "arrive":
      return "Arrive at destination";
    case "turn":
    case "end of road":
    case "fork":
    case "off ramp":
    case "on ramp":
      return mod ? `Turn ${mod}${onto}` : `Continue${onto}`;
    case "merge":
      return mod ? `Merge ${mod}${onto}` : `Merge${onto}`;
    case "roundabout":
    case "rotary": {
      const exit = step.maneuver?.exit;
      const exitLabel = exit ? `take exit ${exit}` : "continue through roundabout";
      return road ? `At roundabout, ${exitLabel} onto ${road}` : `At roundabout, ${exitLabel}`;
    }
    case "new name":
    case "continue":
    default:
      return mod === "straight" || !mod
        ? road
          ? `Continue on ${road}`
          : "Continue straight"
        : `Keep ${mod}${onto}`;
  }
}

function buildFallbackRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
) {
  const straightKm = haversineKm(fromLat, fromLng, toLat, toLng);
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
      Number((fromLat + (toLat - fromLat) * t).toFixed(6)),
      Number((fromLng + (toLng - fromLng) * t).toFixed(6)),
    ]);
  }

  const steps: RouteStepResponse[] = [
    {
      instruction: "Head toward the job location",
      roadName: "",
      distanceMeters,
      durationSeconds,
      maneuverType: "depart",
      location: [fromLat, fromLng],
    },
    {
      instruction: "Arrive at destination",
      roadName: "",
      distanceMeters: 0,
      durationSeconds: 0,
      maneuverType: "arrive",
      location: [toLat, toLng],
    },
  ];

  return {
    source: "fallback" as const,
    coordinates,
    distanceMeters,
    durationSeconds,
    steps,
  };
}

export async function GET(request: NextRequest) {
  const fromLat = Number(request.nextUrl.searchParams.get("fromLat"));
  const fromLng = Number(request.nextUrl.searchParams.get("fromLng"));
  const toLat = Number(request.nextUrl.searchParams.get("toLat"));
  const toLng = Number(request.nextUrl.searchParams.get("toLng"));

  if (!isValidCoord(fromLat, fromLng) || !isValidCoord(toLat, toLng)) {
    return NextResponse.json(
      { error: "Valid fromLat, fromLng, toLat, and toLng query parameters are required." },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const osrmUrl =
      `https://router.project-osrm.org/route/v1/driving/` +
      `${fromLng},${fromLat};${toLng},${toLat}` +
      `?overview=full&geometries=geojson&steps=true`;

    const res = await fetch(osrmUrl, {
      headers: {
        "User-Agent": "ProLink-Lahore/1.0",
        Accept: "application/json",
      },
      signal: controller.signal,
      cache: "no-store",
    });

    if (res.ok) {
      const json = (await res.json()) as OsrmResponse;
      const route = json.routes?.[0];
      const rawCoords = route?.geometry?.coordinates;

      if (
        json.code === "Ok" &&
        route &&
        Array.isArray(rawCoords) &&
        rawCoords.length >= 2
      ) {
        const coordinates: [number, number][] = rawCoords
          .filter(
            (pt): pt is [number, number] =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              Number.isFinite(pt[0]) &&
              Number.isFinite(pt[1])
          )
          .map(([lng, lat]) => [lat, lng]);

        if (coordinates.length >= 2) {
          const rawSteps = route.legs?.[0]?.steps ?? [];
          const steps: RouteStepResponse[] = rawSteps.map((step) => {
            const loc = step.maneuver?.location;
            const lat =
              Array.isArray(loc) && Number.isFinite(loc[1]) ? loc[1] : toLat;
            const lng =
              Array.isArray(loc) && Number.isFinite(loc[0]) ? loc[0] : toLng;

            return {
              instruction: formatStepInstruction(step),
              roadName: (step.name || step.ref || "").trim(),
              distanceMeters: Math.max(0, Math.round(Number(step.distance ?? 0))),
              durationSeconds: Math.max(0, Math.round(Number(step.duration ?? 0))),
              maneuverType: step.maneuver?.type ?? "continue",
              maneuverModifier: step.maneuver?.modifier,
              location: [lat, lng],
            };
          });

          return NextResponse.json({
            source: "osrm" as const,
            coordinates,
            distanceMeters: Math.max(0, Math.round(Number(route.distance ?? 0))),
            durationSeconds: Math.max(0, Math.round(Number(route.duration ?? 0))),
            steps,
          });
        }
      }
    }
  } catch {
    // Fall back to interpolated route if OSRM is unreachable or timed out
  } finally {
    clearTimeout(timer);
  }

  return NextResponse.json(buildFallbackRoute(fromLat, fromLng, toLat, toLng));
}
