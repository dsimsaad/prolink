import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { getDefaultProfessionalImage } from "@/lib/customer/marketplace-images";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import {
  SEEDED_LANDING_PROFESSIONALS,
  rankPublicProfessionals,
  type PublicLandingProfessional,
  type PublicProfessionalSearchResponse,
} from "@/lib/public/public-professionals";

interface RpcLandingProRow {
  profile_id: string;
  full_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  years_experience: number | null;
  availability: string | null;
  verified: boolean | null;
  rating_count: number | null;
  avg_rating: number | string | null;
  level: number | null;
  category_names: string[] | null;
  skill_tags: string[] | null;
  area_names: string[] | null;
}

const CACHE_TTL_MS = 60_000;

let cachedDirectory: {
  professionals: PublicLandingProfessional[];
  source: "supabase" | "seeded-fallback";
  expiresAt: number;
} | null = null;

function normalizeAvailability(
  raw: string | null | undefined
): "available" | "busy" | "offline" {
  if (raw === "busy" || raw === "offline") return raw;
  return "available";
}

function mapRpcRowToPublicPro(row: RpcLandingProRow): PublicLandingProfessional {
  const categoryNames = Array.isArray(row.category_names)
    ? row.category_names.map((c) => String(c).trim()).filter(Boolean)
    : [];
  const skillTags = Array.isArray(row.skill_tags)
    ? row.skill_tags.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const areaNames = Array.isArray(row.area_names)
    ? row.area_names
        .map((a) => formatAreaDisplayName(String(a)))
        .filter(Boolean)
    : [];

  const profileId = String(row.profile_id);
  const rawAvatar =
    typeof row.avatar_url === "string" && row.avatar_url.trim().length > 0
      ? row.avatar_url.trim()
      : null;

  const parsedRating =
    row.avg_rating !== null && row.avg_rating !== undefined
      ? Number(row.avg_rating)
      : null;
  const avgRating =
    parsedRating !== null && Number.isFinite(parsedRating)
      ? Math.round(Math.min(5, Math.max(1, parsedRating)) * 100) / 100
      : null;

  return {
    profile_id: profileId,
    full_name: (row.full_name ?? "").trim() || "Professional",
    bio: row.bio ? String(row.bio).trim() : null,
    image_url:
      rawAvatar ?? getDefaultProfessionalImage(categoryNames, profileId),
    years_experience: Math.max(0, Number(row.years_experience ?? 0)),
    availability: normalizeAvailability(row.availability),
    verified: Boolean(row.verified),
    rating_count: Math.max(0, Number(row.rating_count ?? 0)),
    avg_rating: avgRating,
    level: Math.max(1, Number(row.level ?? 1)),
    category_names: categoryNames,
    skill_tags: skillTags,
    area_names: areaNames,
    is_live_db: true,
  };
}

async function loadPublicDirectory(): Promise<{
  professionals: PublicLandingProfessional[];
  source: "supabase" | "seeded-fallback";
}> {
  const now = Date.now();
  if (cachedDirectory && now < cachedDirectory.expiresAt) {
    return {
      professionals: cachedDirectory.professionals,
      source: cachedDirectory.source,
    };
  }

  try {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const { data, error } = await supabase.rpc(
      "get_public_landing_professionals"
    );

    if (!error && Array.isArray(data) && data.length > 0) {
      const mapped = (data as RpcLandingProRow[]).map(mapRpcRowToPublicPro);
      cachedDirectory = {
        professionals: mapped,
        source: "supabase",
        expiresAt: now + CACHE_TTL_MS,
      };
      return { professionals: mapped, source: "supabase" };
    }
  } catch {
    // Fall through to non-PII seeded catalog if RPC is unavailable
  }

  cachedDirectory = {
    professionals: SEEDED_LANDING_PROFESSIONALS,
    source: "seeded-fallback",
    expiresAt: now + CACHE_TTL_MS,
  };
  return {
    professionals: SEEDED_LANDING_PROFESSIONALS,
    source: "seeded-fallback",
  };
}

function sortTopProfessionals(
  list: readonly PublicLandingProfessional[]
): PublicLandingProfessional[] {
  return [...list].sort((a, b) => {
    const availA = a.availability === "available" ? 1 : 0;
    const availB = b.availability === "available" ? 1 : 0;
    if (availB !== availA) return availB - availA;

    const ratingA = a.avg_rating ?? 0;
    const ratingB = b.avg_rating ?? 0;
    if (ratingB !== ratingA) return ratingB - ratingA;

    if (b.rating_count !== a.rating_count) {
      return b.rating_count - a.rating_count;
    }
    return b.years_experience - a.years_experience;
  });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQuery = (url.searchParams.get("q") ?? "").slice(0, 160);
  const cleanQuery = rawQuery.trim();

  const { professionals: directory, source } = await loadPublicDirectory();

  if (!cleanQuery) {
    const sorted = sortTopProfessionals(directory);
    const payload: PublicProfessionalSearchResponse = {
      query: "",
      detectedIntent: null,
      totalCount: sorted.length,
      professionals: sorted.slice(0, 5),
      source,
    };
    return NextResponse.json(payload);
  }

  const { matched, detectedIntent } = rankPublicProfessionals(
    directory,
    cleanQuery
  );

  const payload: PublicProfessionalSearchResponse = {
    query: cleanQuery,
    detectedIntent,
    totalCount: matched.length,
    professionals: matched.slice(0, 5),
    source,
  };
  return NextResponse.json(payload);
}
