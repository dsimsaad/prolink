import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import {
  calculateLevelFromXp,
  estimateXpFromHistory,
} from "@/lib/levels/xp";
import type {
  AreaOption,
  CategoryOption,
  JobStatus,
  JobUrgency,
  MarketplaceProfessional,
  MarketplaceProfessionalDetail,
  MarketplaceProfessionalReview,
  PopularPublicJob,
} from "@/lib/customer/types";

function getFirstName(fullName: string | null | undefined): string {
  const clean = (fullName ?? "").trim();
  if (!clean) return "Customer";
  return clean.split(/\s+/)[0] || "Customer";
}

function normalizeAvailability(
  raw: unknown
): MarketplaceProfessional["availability"] {
  if (raw === "busy" || raw === "offline") return raw;
  return "available";
}

function computePopularityScore(args: {
  ratingCount: number;
  avgRating: number | null;
  completedJobsCount: number;
  yearsExperience: number;
  verified: boolean;
  availability: MarketplaceProfessional["availability"];
}): number {
  const ratingValue = args.avgRating ?? 3.8;
  const availBoost = args.availability === "available" ? 4 : 0;
  return (
    args.completedJobsCount * 4 +
    args.ratingCount * 3 +
    ratingValue * 5 +
    Math.min(args.yearsExperience, 25) * 0.5 +
    (args.verified ? 3 : 0) +
    availBoost
  );
}

export async function fetchMarketplaceDiscovery(viewerId: string): Promise<{
  professionals: MarketplaceProfessional[];
  categories: CategoryOption[];
  areas: AreaOption[];
  popularJobs: PopularPublicJob[];
}> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const [
    proProfilesRes,
    catsRes,
    areasRes,
    skillsRes,
    proAreasRes,
    reviewsRes,
    statsRes,
    popularJobsRes,
    avatarRes,
    xpRes,
  ] = await Promise.all([
    supabase
      .from("professional_profiles")
      .select(
        "profile_id, bio, years_experience, availability, verified, status, rating_count, rating_sum, avg_rating_bayes, updated_at"
      )
      .eq("status", "approved"),
    supabase
      .from("categories")
      .select("id, name, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("areas")
      .select("id, name, lat, lng")
      .order("name", { ascending: true }),
    supabase
      .from("professional_skills")
      .select("professional_id, category_id, skill_tags"),
    supabase
      .from("professional_areas")
      .select("professional_id, area_id"),
    supabase
      .from("reviews")
      .select("professional_id, rating"),
    supabase.rpc("get_marketplace_directory_stats"),
    supabase.rpc("get_popular_public_jobs", { p_limit: 6 }),
    supabase
      .from("professional_profiles")
      .select("profile_id, avatar_url")
      .eq("status", "approved"),
    supabase
      .from("professional_profiles")
      .select("profile_id, xp, level")
      .eq("status", "approved"),
  ]);

  const xpMap = new Map<string, { xp: number; level: number }>();
  if (!xpRes.error && Array.isArray(xpRes.data)) {
    for (const row of xpRes.data) {
      if (row.profile_id) {
        const xpVal = Math.max(0, Number(row.xp ?? 0));
        const lvlVal = Math.max(1, Number(row.level ?? calculateLevelFromXp(xpVal)));
        xpMap.set(String(row.profile_id), { xp: xpVal, level: lvlVal });
      }
    }
  }

  const avatarMap = new Map<string, string>();
  if (!avatarRes.error && Array.isArray(avatarRes.data)) {
    for (const row of avatarRes.data) {
      if (row.profile_id && row.avatar_url) {
        avatarMap.set(String(row.profile_id), String(row.avatar_url));
      }
    }
  }

  const categories: CategoryOption[] = (catsRes.data ?? []).map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    is_active: Boolean(row.is_active),
  }));

  const areas: AreaOption[] = (areasRes.data ?? []).map((row) => {
    const lat =
      row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
    const lng =
      row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
    return {
      id: Number(row.id),
      name: formatAreaDisplayName(String(row.name), lat, lng),
      lat,
      lng,
    };
  });

  const categoryNameMap = new Map<number, string>();
  for (const c of categories) categoryNameMap.set(c.id, c.name);

  const areaNameMap = new Map<number, string>();
  for (const a of areas) areaNameMap.set(a.id, a.name);

  const rawPros = proProfilesRes.data ?? [];
  const profileIds = rawPros.map((p) => String(p.profile_id));

  const profileMap = new Map<
    string,
    { full_name: string; is_suspended: boolean }
  >();
  if (profileIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name, is_suspended")
      .in("id", profileIds);
    for (const p of profileRows ?? []) {
      profileMap.set(String(p.id), {
        full_name: String(p.full_name || "Professional"),
        is_suspended: Boolean(p.is_suspended),
      });
    }
  }

  const skillsByPro = new Map<
    string,
    { categoryIds: number[]; tags: Set<string> }
  >();
  for (const s of skillsRes.data ?? []) {
    const pid = String(s.professional_id);
    const catId = Number(s.category_id);
    const entry = skillsByPro.get(pid) ?? {
      categoryIds: [],
      tags: new Set<string>(),
    };
    if (!entry.categoryIds.includes(catId)) {
      entry.categoryIds.push(catId);
    }
    if (Array.isArray(s.skill_tags)) {
      for (const tag of s.skill_tags) {
        const cleanTag = String(tag).trim();
        if (cleanTag) entry.tags.add(cleanTag);
      }
    }
    skillsByPro.set(pid, entry);
  }

  const areasByPro = new Map<string, number[]>();
  for (const pa of proAreasRes.data ?? []) {
    const pid = String(pa.professional_id);
    const areaId = Number(pa.area_id);
    const list = areasByPro.get(pid) ?? [];
    if (!list.includes(areaId)) list.push(areaId);
    areasByPro.set(pid, list);
  }

  const reviewAggByPro = new Map<
    string,
    { count: number; sum: number; ratings: number[] }
  >();
  for (const r of reviewsRes.data ?? []) {
    const pid = String(r.professional_id);
    const ratingVal = Number(r.rating ?? 0);
    const cur = reviewAggByPro.get(pid) ?? { count: 0, sum: 0, ratings: [] };
    cur.count += 1;
    cur.sum += ratingVal;
    cur.ratings.push(ratingVal);
    reviewAggByPro.set(pid, cur);
  }

  const statsByPro = new Map<
    string,
    { completedJobs: number; startingPrice: number | null }
  >();
  if (!statsRes.error && Array.isArray(statsRes.data)) {
    for (const row of statsRes.data as Array<{
      profile_id?: string;
      completed_jobs_count?: number;
      typical_price?: number | null;
      starting_price?: number | null;
    }>) {
      if (!row.profile_id) continue;
      const rawPrice =
        row.starting_price !== null && row.starting_price !== undefined
          ? Number(row.starting_price)
          : row.typical_price !== null && row.typical_price !== undefined
            ? Number(row.typical_price)
            : null;
      statsByPro.set(String(row.profile_id), {
        completedJobs: Number(row.completed_jobs_count ?? 0),
        startingPrice: rawPrice,
      });
    }
  }

  const professionals: MarketplaceProfessional[] = [];
  for (const row of rawPros) {
    const pid = String(row.profile_id);
    const baseProfile = profileMap.get(pid);
    if (baseProfile?.is_suspended) continue;

    const skillInfo = skillsByPro.get(pid);
    const proAreaIds = areasByPro.get(pid) ?? [];
    const proCatIds = skillInfo?.categoryIds ?? [];

    const ratingCount =
      reviewAggByPro.get(pid)?.count ?? Number(row.rating_count ?? 0);
    const ratingSum =
      reviewAggByPro.get(pid)?.sum ?? Number(row.rating_sum ?? 0);
    const avgRating =
      ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null;
    const avgRatingBayes = Number(row.avg_rating_bayes ?? avgRating ?? 0);

    const yearsExperience = Number(row.years_experience ?? 0);
    const availability = normalizeAvailability(row.availability);
    const verified = Boolean(row.verified);
    const stats = statsByPro.get(pid);
    const completedJobsCount = stats?.completedJobs ?? 0;
    const dbXpEntry = xpMap.get(pid);
    const resolvedXp = dbXpEntry
      ? dbXpEntry.xp
      : estimateXpFromHistory({
          completedJobsCount,
          reviewRatings: reviewAggByPro.get(pid)?.ratings,
        });
    const resolvedLevel = dbXpEntry
      ? dbXpEntry.level
      : calculateLevelFromXp(resolvedXp);

    professionals.push({
      profile_id: pid,
      full_name: baseProfile?.full_name ?? "Professional",
      avatar_url: avatarMap.get(pid) ?? null,
      bio: row.bio ? String(row.bio) : null,
      years_experience: yearsExperience,
      availability,
      verified,
      rating_count: ratingCount,
      avg_rating: avgRating,
      avg_rating_bayes: avgRatingBayes,
      category_ids: proCatIds,
      category_names: proCatIds
        .map((id) => categoryNameMap.get(id))
        .filter((name): name is string => Boolean(name)),
      skill_tags: Array.from(skillInfo?.tags ?? []),
      area_ids: proAreaIds,
      area_names: proAreaIds
        .map((id) => areaNameMap.get(id))
        .filter((name): name is string => Boolean(name)),
      completed_jobs_count: completedJobsCount,
      xp: resolvedXp,
      level: resolvedLevel,
      starting_price: stats?.startingPrice ?? null,
      popularity_score: computePopularityScore({
        ratingCount,
        avgRating,
        completedJobsCount,
        yearsExperience,
        verified,
        availability,
      }),
      updated_at: String(row.updated_at),
      is_self: pid === viewerId,
    });
  }

  professionals.sort((a, b) => b.popularity_score - a.popularity_score);

  const popularJobs: PopularPublicJob[] = [];
  if (!popularJobsRes.error && Array.isArray(popularJobsRes.data)) {
    for (const row of popularJobsRes.data as Array<{
      id?: string;
      title?: string;
      category_id?: number;
      area_id?: number;
      budget_min?: number | null;
      budget_max?: number | null;
      urgency?: string;
      status?: string;
      offer_count?: number;
      created_at?: string;
    }>) {
      if (!row.id || !row.title) continue;
      const catId = Number(row.category_id ?? 0);
      const areaId = Number(row.area_id ?? 0);
      popularJobs.push({
        id: String(row.id),
        title: String(row.title),
        category_id: catId,
        category_name: categoryNameMap.get(catId) ?? "General",
        area_id: areaId,
        area_name: areaNameMap.get(areaId) ?? "Lahore",
        budget_min:
          row.budget_min !== null && row.budget_min !== undefined
            ? Number(row.budget_min)
            : null,
        budget_max:
          row.budget_max !== null && row.budget_max !== undefined
            ? Number(row.budget_max)
            : null,
        urgency: (row.urgency === "urgent" ? "urgent" : "normal") as JobUrgency,
        status: String(row.status ?? "Open") as JobStatus,
        offer_count: Number(row.offer_count ?? 0),
        created_at: String(row.created_at ?? ""),
      });
    }
  }

  return {
    professionals,
    categories,
    areas,
    popularJobs,
  };
}

export async function fetchMarketplaceProfessionalDetail(
  professionalId: string,
  viewerId: string
): Promise<{
  professional: MarketplaceProfessionalDetail | null;
  categories: CategoryOption[];
  areas: AreaOption[];
}> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const [
    proRes,
    profileRes,
    skillsRes,
    proAreasRes,
    reviewsRes,
    catsRes,
    areasRes,
    statsRes,
    avatarRes,
    xpRes,
  ] = await Promise.all([
    supabase
      .from("professional_profiles")
      .select(
        "profile_id, bio, years_experience, availability, verified, status, rating_count, rating_sum, avg_rating_bayes, updated_at"
      )
      .eq("profile_id", professionalId)
      .eq("status", "approved")
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, full_name, is_suspended")
      .eq("id", professionalId)
      .maybeSingle(),
    supabase
      .from("professional_skills")
      .select("category_id, skill_tags")
      .eq("professional_id", professionalId),
    supabase
      .from("professional_areas")
      .select("area_id")
      .eq("professional_id", professionalId),
    supabase
      .from("reviews")
      .select("id, job_id, reviewer_id, rating, comment, created_at")
      .eq("professional_id", professionalId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("categories")
      .select("id, name, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("areas")
      .select("id, name, lat, lng")
      .order("name", { ascending: true }),
    supabase.rpc("get_marketplace_directory_stats"),
    supabase
      .from("professional_profiles")
      .select("avatar_url")
      .eq("profile_id", professionalId)
      .eq("status", "approved")
      .maybeSingle(),
    supabase
      .from("professional_profiles")
      .select("xp, level")
      .eq("profile_id", professionalId)
      .eq("status", "approved")
      .maybeSingle(),
  ]);

  const categories: CategoryOption[] = (catsRes.data ?? []).map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    is_active: Boolean(row.is_active),
  }));

  const areas: AreaOption[] = (areasRes.data ?? []).map((row) => {
    const lat =
      row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
    const lng =
      row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
    return {
      id: Number(row.id),
      name: formatAreaDisplayName(String(row.name), lat, lng),
      lat,
      lng,
    };
  });

  if (!proRes.data || !profileRes.data || profileRes.data.is_suspended) {
    return { professional: null, categories, areas };
  }

  const categoryNameMap = new Map<number, string>();
  for (const c of categories) categoryNameMap.set(c.id, c.name);

  const areaNameMap = new Map<number, string>();
  for (const a of areas) areaNameMap.set(a.id, a.name);

  const rawReviews = reviewsRes.data ?? [];
  const reviewerIds = Array.from(
    new Set(rawReviews.map((r) => String(r.reviewer_id)))
  );

  const reviewerNameMap = new Map<string, string>();
  if (reviewerIds.length > 0) {
    const { data: reviewerRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", reviewerIds);
    for (const p of reviewerRows ?? []) {
      reviewerNameMap.set(
        String(p.id),
        getFirstName(p.full_name ? String(p.full_name) : null)
      );
    }
  }

  const reviews: MarketplaceProfessionalReview[] = rawReviews.map((r) => ({
    id: String(r.id),
    job_id: String(r.job_id),
    job_title: null,
    reviewer_first_name:
      reviewerNameMap.get(String(r.reviewer_id)) ?? "Customer",
    rating: Number(r.rating),
    comment: r.comment ? String(r.comment) : null,
    created_at: String(r.created_at),
  }));

  const categoryIds: number[] = [];
  const tagSet = new Set<string>();
  for (const s of skillsRes.data ?? []) {
    const cid = Number(s.category_id);
    if (!categoryIds.includes(cid)) categoryIds.push(cid);
    if (Array.isArray(s.skill_tags)) {
      for (const t of s.skill_tags) {
        const clean = String(t).trim();
        if (clean) tagSet.add(clean);
      }
    }
  }

  const areaIds = Array.from(
    new Set((proAreasRes.data ?? []).map((a) => Number(a.area_id)))
  );

  let completedJobsCount = 0;
  let startingPrice: number | null = null;
  if (!statsRes.error && Array.isArray(statsRes.data)) {
    const match = (
      statsRes.data as Array<{
        profile_id?: string;
        completed_jobs_count?: number;
        typical_price?: number | null;
        starting_price?: number | null;
      }>
    ).find((r) => String(r.profile_id) === professionalId);
    if (match) {
      completedJobsCount = Number(match.completed_jobs_count ?? 0);
      startingPrice =
        match.starting_price !== null && match.starting_price !== undefined
          ? Number(match.starting_price)
          : match.typical_price !== null && match.typical_price !== undefined
            ? Number(match.typical_price)
            : null;
    }
  }

  const ratingCount =
    reviews.length > 0 ? reviews.length : Number(proRes.data.rating_count ?? 0);
  const ratingSum =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0)
      : Number(proRes.data.rating_sum ?? 0);
  const avgRating =
    ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null;
  const yearsExperience = Number(proRes.data.years_experience ?? 0);
  const availability = normalizeAvailability(proRes.data.availability);
  const verified = Boolean(proRes.data.verified);
  const resolvedXp =
    !xpRes.error && xpRes.data
      ? Math.max(0, Number(xpRes.data.xp ?? 0))
      : estimateXpFromHistory({
          completedJobsCount,
          reviewRatings: reviews.map((r) => r.rating),
        });
  const resolvedLevel =
    !xpRes.error && xpRes.data
      ? Math.max(1, Number(xpRes.data.level ?? calculateLevelFromXp(resolvedXp)))
      : calculateLevelFromXp(resolvedXp);

  return {
    professional: {
      profile_id: professionalId,
      full_name: String(profileRes.data.full_name || "Professional"),
      avatar_url:
        !avatarRes.error && avatarRes.data?.avatar_url
          ? String(avatarRes.data.avatar_url)
          : null,
      bio: proRes.data.bio ? String(proRes.data.bio) : null,
      years_experience: yearsExperience,
      availability,
      verified,
      rating_count: ratingCount,
      avg_rating: avgRating,
      avg_rating_bayes: Number(proRes.data.avg_rating_bayes ?? avgRating ?? 0),
      category_ids: categoryIds,
      category_names: categoryIds
        .map((id) => categoryNameMap.get(id))
        .filter((n): n is string => Boolean(n)),
      skill_tags: Array.from(tagSet),
      area_ids: areaIds,
      area_names: areaIds
        .map((id) => areaNameMap.get(id))
        .filter((n): n is string => Boolean(n)),
      completed_jobs_count: completedJobsCount,
      xp: resolvedXp,
      level: resolvedLevel,
      starting_price: startingPrice,
      popularity_score: computePopularityScore({
        ratingCount,
        avgRating,
        completedJobsCount,
        yearsExperience,
        verified,
        availability,
      }),
      updated_at: String(proRes.data.updated_at),
      is_self: professionalId === viewerId,
      reviews,
    },
    categories,
    areas,
  };
}
