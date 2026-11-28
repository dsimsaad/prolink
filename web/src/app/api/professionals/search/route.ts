import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { rankProfessionalsLocally } from "@/lib/customer/professional-search";

interface SearchCandidatePayload {
  profile_id: string;
  full_name: string;
  bio: string | null;
  category_names: string[];
  skill_tags: string[];
  area_names: string[];
  avg_rating: number | null;
  rating_count: number;
  years_experience: number;
  availability: "available" | "busy" | "offline";
}

function getInsightBaseUrl(): string {
  const configured =
    process.env.INSIGHT_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_INSIGHT_API_URL?.trim();
  const raw =
    configured && configured.length > 0 ? configured : "http://localhost:8000";
  return raw.replace(/\/+$/, "");
}

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    query?: unknown;
    candidates?: unknown;
  };
  try {
    body = (await request.json()) as { query?: unknown; candidates?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const query = typeof body.query === "string" ? body.query.trim() : "";
  const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
  const candidates: SearchCandidatePayload[] = rawCandidates
    .slice(0, 500)
    .filter(
      (item): item is SearchCandidatePayload =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as SearchCandidatePayload).profile_id === "string"
    )
    .map((c) => ({
      profile_id: c.profile_id,
      full_name: String(c.full_name ?? ""),
      bio: c.bio ? String(c.bio) : "",
      category_names: Array.isArray(c.category_names)
        ? c.category_names.map(String)
        : [],
      skill_tags: Array.isArray(c.skill_tags) ? c.skill_tags.map(String) : [],
      area_names: Array.isArray(c.area_names) ? c.area_names.map(String) : [],
      avg_rating:
        typeof c.avg_rating === "number" && Number.isFinite(c.avg_rating)
          ? Math.min(5, Math.max(0, c.avg_rating))
          : 0,
      rating_count:
        typeof c.rating_count === "number" && Number.isFinite(c.rating_count)
          ? Math.max(0, Math.round(c.rating_count))
          : 0,
      years_experience:
        typeof c.years_experience === "number" &&
        Number.isFinite(c.years_experience)
          ? Math.max(0, Math.round(c.years_experience))
          : 0,
      availability:
        c.availability === "busy" || c.availability === "offline"
          ? c.availability
          : "available",
    }));

  if (!query) {
    return NextResponse.json({
      ids: candidates.map((c) => c.profile_id),
      detectedIntent: null,
      engine: "local-tfidf",
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);

  try {
    const pyRes = await fetch(`${getInsightBaseUrl()}/search-professionals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: query.slice(0, 200),
        candidates,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (pyRes.ok) {
      const data = (await pyRes.json()) as {
        detected_intent?: string | null;
        hits?: Array<{ profile_id?: string }>;
      };
      if (Array.isArray(data.hits)) {
        return NextResponse.json({
          ids: data.hits
            .map((h) => h.profile_id)
            .filter((id): id is string => typeof id === "string"),
          detectedIntent:
            typeof data.detected_intent === "string"
              ? data.detected_intent
              : null,
          engine: "python-insight",
        });
      }
    }
  } catch {
    // Insight service is optional at runtime; fall through to deterministic TF-IDF ranker
  } finally {
    clearTimeout(timeout);
  }

  const localResult = rankProfessionalsLocally(candidates, query);
  return NextResponse.json(localResult);
}
