import type { SupabaseClient } from "@supabase/supabase-js";
import { getSeriesColor } from "@/lib/analytics/format";
import { formatAreaDisplayName } from "@/lib/geo/lahore-places";
import { mergeHistoricalResearchWithLivePayload } from "@/lib/insights/lahore-historical-research";
import type {
  AdminInsightsGrowthPoint,
  AreaMarketRecord,
  CategorySupplyRecord,
  CompetitionLevel,
  DemandTier,
  InsightCategoryOption,
  MarketplaceInsightsPayload,
  MonthlyCategoryRecord,
  ProInsightsContext,
} from "@/lib/insights/types";

const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function getKarachiYearMonth(iso: string): {
  year: number;
  month: number; // 1-12
  monthKey: string;
  monthLabel: string;
} | null {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const shifted = new Date(parsed.getTime() + KARACHI_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const monthIdx = shifted.getUTCMonth();
  const month = monthIdx + 1;
  const monthKey = `${year}-${String(month).padStart(2, "0")}`;
  const shortYear = String(year).slice(-2);
  const monthLabel = `${SHORT_MONTHS[monthIdx] ?? ""} '${shortYear}`;
  return { year, month, monthKey, monthLabel };
}

function formatMonthLabel(year: number, month1To12: number): string {
  const shortMonth = SHORT_MONTHS[month1To12 - 1] ?? "";
  const shortYear = String(year).slice(-2);
  return `${shortMonth} '${shortYear}`;
}

function computeDemandRatio(jobs: number, pros: number): number | null {
  if (jobs === 0 && pros === 0) return null;
  if (pros === 0) return jobs > 0 ? Number((jobs * 2).toFixed(2)) : 0;
  return Number((jobs / pros).toFixed(2));
}

function classifyCompetition(
  demandSharePct: number,
  supplySharePct: number
): CompetitionLevel {
  if (demandSharePct <= 0) return "Competitive";
  if (supplySharePct <= 0) return "Low";
  const ratio = demandSharePct / supplySharePct;
  if (ratio >= 1.25) return "Low";
  if (ratio <= 0.75) return "Competitive";
  return "Balanced";
}

function classifyDemandTier(
  sharePct: number,
  maxSharePct: number
): DemandTier {
  if (maxSharePct <= 0 || sharePct <= 0) return "Emerging";
  const rel = sharePct / maxSharePct;
  if (rel >= 0.65) return "High";
  if (rel >= 0.3) return "Moderate";
  return "Emerging";
}

/**
 * Strips all exact platform-wide counts, pro headcounts, and PKR GMV totals
 * from a payload destined for the Professional Portal, replacing them with
 * mathematically equivalent unitless share weights (preserving all percentages,
 * trend momentum, seasonal indices, rankings, and supply-vs-demand ratios
 * without leaking proprietary platform volumes).
 */
function redactPlatformNumbersForPro(
  raw: MarketplaceInsightsPayload
): MarketplaceInsightsPayload {
  const totalJobsBase = Math.max(
    raw.totals.totalPostedJobs,
    raw.monthlyCategory.reduce((s, r) => s + r.totalJobs, 0)
  );
  const totalRevBase = Math.max(
    raw.totals.totalRevenuePkr,
    raw.monthlyCategory.reduce((s, r) => s + r.completedRevenuePkr, 0)
  );
  const totalSupplyAssignments = raw.categorySupply.reduce(
    (s, r) => s + r.approvedPros,
    0
  );

  // Keep actual overall Lahore market volume & PKR when blended with 10-year market research;
  // otherwise normalize to unitless weights so raw ProLink-only totals stay redacted.
  const keepOverallMarketNumbers = Boolean(raw.researchContext?.included);
  const scaleJob = (n: number): number =>
    keepOverallMarketNumbers
      ? n
      : totalJobsBase > 0
        ? Number(((n / totalJobsBase) * 1000).toFixed(4))
        : 0;
  const scaleRev = (n: number): number =>
    keepOverallMarketNumbers
      ? n
      : totalRevBase > 0
        ? Number(((n / totalRevBase) * 1000).toFixed(4))
        : 0;

  const redactedMonthly: MonthlyCategoryRecord[] = raw.monthlyCategory.map(
    (row) => ({
      ...row,
      totalJobs: scaleJob(row.totalJobs),
      openJobs: scaleJob(row.openJobs),
      filledJobs: scaleJob(row.filledJobs),
      completedJobs: scaleJob(row.completedJobs),
      cancelledJobs: scaleJob(row.cancelledJobs),
      urgentJobs: scaleJob(row.urgentJobs),
      completedRevenuePkr: scaleRev(row.completedRevenuePkr),
    })
  );

  const redactedSupply: CategorySupplyRecord[] = raw.categorySupply.map(
    (row) => {
      const share =
        totalSupplyAssignments > 0
          ? Number(((row.approvedPros / totalSupplyAssignments) * 100).toFixed(1))
          : 0;
      return {
        categoryId: row.categoryId,
        approvedPros: share,
        availablePros:
          totalSupplyAssignments > 0
            ? Number(
                ((row.availablePros / totalSupplyAssignments) * 100).toFixed(1)
              )
            : 0,
        supplySharePct: share,
        avgStartingPrice: null,
      };
    }
  );

  const redactedAreas: AreaMarketRecord[] = raw.areaDemand.map((area) => ({
    areaId: area.areaId,
    areaName: area.areaName,
    lat: area.lat,
    lng: area.lng,
    totalJobs: 0,
    openJobs: 0,
    completedJobs: 0,
    jobsLast90d: 0,
    completedRevenuePkr: 0,
    approvedPros: 0,
    availablePros: 0,
    demandSharePct: area.demandSharePct,
    supplySharePct: area.supplySharePct,
    demandTier: area.demandTier,
    competitionLevel: area.competitionLevel,
    demandToSupplyRatio: null,
  }));

  return {
    ...raw,
    privacyRedacted: true,
    monthlyCategory: redactedMonthly,
    categorySupply: redactedSupply,
    areaDemand: redactedAreas,
    totals: {
      totalPostedJobs: 0,
      totalCompletedJobs: 0,
      totalOpenJobs: 0,
      totalFilledJobs: 0,
      totalRevenuePkr: 0,
      totalApprovedPros: 0,
      totalAvailablePros: 0,
    },
  };
}

interface RpcSnapshotShape {
  categories?: { id: number; name: string }[];
  monthly_category?: {
    month_key: string;
    year: number;
    month: number;
    category_id: number;
    total_jobs: number;
    open_jobs: number;
    filled_jobs: number;
    completed_jobs: number;
    cancelled_jobs: number;
    urgent_jobs: number;
    completed_revenue_pkr: number | string;
  }[];
  category_supply?: {
    category_id: number;
    approved_pros: number;
    available_pros: number;
    avg_starting_price: number | string | null;
  }[];
  area_demand?: {
    area_id: number;
    area_name: string;
    lat: number | string | null;
    lng: number | string | null;
    total_jobs: number;
    open_jobs: number;
    completed_jobs: number;
    jobs_last_90d: number;
    completed_revenue_pkr: number | string;
    approved_pros: number;
    available_pros: number;
  }[];
  summary?: {
    total_posted_jobs: number;
    total_completed_jobs: number;
    total_open_jobs: number;
    total_filled_jobs: number;
    total_revenue_pkr: number | string;
    total_approved_pros: number;
    total_available_pros: number;
    earliest_job_at: string | null;
    latest_job_at: string | null;
  };
}

function mapRpcSnapshot(
  rpcData: RpcSnapshotShape,
  mode: "pro" | "admin"
): MarketplaceInsightsPayload {
  const categories: InsightCategoryOption[] = (rpcData.categories ?? []).map(
    (c, idx) => ({
      id: Number(c.id),
      name: String(c.name),
      color: getSeriesColor(idx),
    })
  );

  const monthlyCategory: MonthlyCategoryRecord[] = (
    rpcData.monthly_category ?? []
  ).map((row) => ({
    monthKey: String(row.month_key),
    year: Number(row.year),
    month: Number(row.month),
    monthLabel: formatMonthLabel(Number(row.year), Number(row.month)),
    categoryId: Number(row.category_id),
    totalJobs: Number(row.total_jobs ?? 0),
    openJobs: Number(row.open_jobs ?? 0),
    filledJobs: Number(row.filled_jobs ?? 0),
    completedJobs: Number(row.completed_jobs ?? 0),
    cancelledJobs: Number(row.cancelled_jobs ?? 0),
    urgentJobs: Number(row.urgent_jobs ?? 0),
    completedRevenuePkr: Math.round(Number(row.completed_revenue_pkr ?? 0)),
  }));

  const rawSupply = rpcData.category_supply ?? [];
  const totalCatSupply = rawSupply.reduce(
    (s, r) => s + Number(r.approved_pros ?? 0),
    0
  );

  const categorySupply: CategorySupplyRecord[] = rawSupply.map((row) => {
    const approvedPros = Number(row.approved_pros ?? 0);
    return {
      categoryId: Number(row.category_id),
      approvedPros,
      availablePros: Number(row.available_pros ?? 0),
      supplySharePct:
        totalCatSupply > 0
          ? Number(((approvedPros / totalCatSupply) * 100).toFixed(1))
          : 0,
      avgStartingPrice:
        row.avg_starting_price !== null && row.avg_starting_price !== undefined
          ? Math.round(Number(row.avg_starting_price))
          : null,
    };
  });

  const rawAreas = rpcData.area_demand ?? [];
  const totalAreaJobs = rawAreas.reduce(
    (s, r) => s + Number(r.total_jobs ?? 0),
    0
  );
  const totalAreaPros = rawAreas.reduce(
    (s, r) => s + Number(r.approved_pros ?? 0),
    0
  );
  const areaShareList = rawAreas.map((r) =>
    totalAreaJobs > 0 ? (Number(r.total_jobs ?? 0) / totalAreaJobs) * 100 : 0
  );
  const maxAreaShare = areaShareList.length > 0 ? Math.max(...areaShareList) : 0;

  const areaDemand: AreaMarketRecord[] = rawAreas.map((row, idx) => {
    const lat =
      row.lat !== null && row.lat !== undefined ? Number(row.lat) : null;
    const lng =
      row.lng !== null && row.lng !== undefined ? Number(row.lng) : null;
    const totalJobs = Number(row.total_jobs ?? 0);
    const approvedPros = Number(row.approved_pros ?? 0);
    const demandSharePct = Number((areaShareList[idx] ?? 0).toFixed(1));
    const supplySharePct =
      totalAreaPros > 0
        ? Number(((approvedPros / totalAreaPros) * 100).toFixed(1))
        : 0;
    return {
      areaId: Number(row.area_id),
      areaName: formatAreaDisplayName(String(row.area_name), lat, lng),
      lat,
      lng,
      totalJobs,
      openJobs: Number(row.open_jobs ?? 0),
      completedJobs: Number(row.completed_jobs ?? 0),
      jobsLast90d: Number(row.jobs_last_90d ?? 0),
      completedRevenuePkr: Math.round(Number(row.completed_revenue_pkr ?? 0)),
      approvedPros,
      availablePros: Number(row.available_pros ?? 0),
      demandSharePct,
      supplySharePct,
      demandTier: classifyDemandTier(demandSharePct, maxAreaShare),
      competitionLevel: classifyCompetition(demandSharePct, supplySharePct),
      demandToSupplyRatio: computeDemandRatio(totalJobs, approvedPros),
    };
  });

  const distinctMonths = new Set(monthlyCategory.map((m) => m.monthKey));
  const distinctCalMonths = new Set(monthlyCategory.map((m) => m.month));
  const summary = rpcData.summary;
  const totalPostedJobs = Number(summary?.total_posted_jobs ?? 0);
  const totalRevenuePkr = Math.round(Number(summary?.total_revenue_pkr ?? 0));

  return {
    mode,
    privacyRedacted: false,
    dataScope: "full_platform",
    generatedAt: new Date().toISOString(),
    earliestJobAt: summary?.earliest_job_at ?? null,
    latestJobAt: summary?.latest_job_at ?? null,
    distinctActiveMonths: distinctMonths.size,
    eligibility: {
      hasDemandData: totalPostedJobs > 0,
      hasRevenueData: totalRevenuePkr > 0,
      hasForecastHistory: distinctMonths.size >= 3 && totalPostedJobs >= 3,
      hasSeasonalHistory: distinctCalMonths.size >= 4 && totalPostedJobs >= 4,
    },
    categories,
    monthlyCategory,
    categorySupply,
    areaDemand,
    totals: {
      totalPostedJobs,
      totalCompletedJobs: Number(summary?.total_completed_jobs ?? 0),
      totalOpenJobs: Number(summary?.total_open_jobs ?? 0),
      totalFilledJobs: Number(summary?.total_filled_jobs ?? 0),
      totalRevenuePkr,
      totalApprovedPros: Number(summary?.total_approved_pros ?? 0),
      totalAvailablePros: Number(summary?.total_available_pros ?? 0),
    },
  };
}

async function buildInsightsFromTables(
  supabase: SupabaseClient,
  mode: "pro" | "admin",
  dataScope: "full_platform" | "limited_rls"
): Promise<MarketplaceInsightsPayload> {
  const [
    categoriesRes,
    areasRes,
    jobsRes,
    offersRes,
    proProfilesRes,
    profilesRes,
    proSkillsRes,
    proAreasRes,
  ] = await Promise.all([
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
      .from("jobs")
      .select(
        "id, category_id, area_id, status, urgency, created_at, updated_at"
      ),
    supabase
      .from("offers")
      .select("job_id, price, status")
      .eq("status", "accepted"),
    supabase
      .from("professional_profiles")
      .select("profile_id, status, availability, starting_price"),
    supabase.from("profiles").select("id, role, is_suspended, created_at"),
    supabase
      .from("professional_skills")
      .select("professional_id, category_id"),
    supabase.from("professional_areas").select("professional_id, area_id"),
  ]);

  const rawCategories = (categoriesRes.data ?? []) as {
    id: number;
    name: string;
  }[];
  const categories: InsightCategoryOption[] = rawCategories.map((c, idx) => ({
    id: Number(c.id),
    name: String(c.name),
    color: getSeriesColor(idx),
  }));

  const rawAreas = (areasRes.data ?? []) as {
    id: number;
    name: string;
    lat: number | null;
    lng: number | null;
  }[];

  const rawJobs = ((jobsRes.data ?? []) as {
    id: string;
    category_id: number;
    area_id: number;
    status: string;
    urgency: string;
    created_at: string;
    updated_at: string;
  }[]).filter((j) => j.status !== "Draft");

  const acceptedPriceByJobId = new Map<string, number>();
  for (const offer of (offersRes.data ?? []) as {
    job_id: string;
    price: number | string;
  }[]) {
    const jobId = String(offer.job_id);
    const price = Number(offer.price ?? 0);
    acceptedPriceByJobId.set(
      jobId,
      Math.max(acceptedPriceByJobId.get(jobId) ?? 0, price)
    );
  }

  let rawProfiles = (profilesRes.data ?? []) as {
    id: string;
    role: string;
    is_suspended?: boolean | null;
    created_at: string;
  }[];
  if (profilesRes.error) {
    const fallback = await supabase
      .from("profiles")
      .select("id, role, created_at");
    rawProfiles = ((fallback.data ?? []) as {
      id: string;
      role: string;
      created_at: string;
    }[]).map((p) => ({ ...p, is_suspended: false }));
  }

  const suspendedIds = new Set(
    rawProfiles.filter((p) => p.is_suspended).map((p) => String(p.id))
  );

  let rawProProfiles = (proProfilesRes.data ?? []) as {
    profile_id: string;
    status: string;
    availability: string;
    starting_price?: number | string | null;
  }[];
  if (proProfilesRes.error) {
    const fallback = await supabase
      .from("professional_profiles")
      .select("profile_id, status, availability");
    rawProProfiles = ((fallback.data ?? []) as {
      profile_id: string;
      status: string;
      availability: string;
    }[]).map((p) => ({ ...p, starting_price: null }));
  }

  const approvedProMap = new Map<
    string,
    { availability: string; startingPrice: number | null }
  >();
  let totalAvailablePros = 0;
  let pendingApplications = 0;

  for (const pp of rawProProfiles) {
    const pid = String(pp.profile_id);
    if (pp.status === "pending") {
      pendingApplications += 1;
      continue;
    }
    if (pp.status === "approved" && !suspendedIds.has(pid)) {
      const avail = pp.availability ?? "available";
      if (avail === "available") totalAvailablePros += 1;
      const sp =
        pp.starting_price !== null &&
        pp.starting_price !== undefined &&
        Number(pp.starting_price) > 0
          ? Number(pp.starting_price)
          : null;
      approvedProMap.set(pid, { availability: avail, startingPrice: sp });
    }
  }

  const monthlyMap = new Map<string, MonthlyCategoryRecord>();
  const areaStatsMap = new Map<
    number,
    {
      totalJobs: number;
      openJobs: number;
      completedJobs: number;
      jobsLast90d: number;
      completedRevenuePkr: number;
    }
  >();

  const nowMs = Date.now();
  const cutoff90dMs = nowMs - 90 * DAY_MS;

  let totalCompletedJobs = 0;
  let totalOpenJobs = 0;
  let totalFilledJobs = 0;
  let totalRevenuePkr = 0;
  let earliestJobAt: string | null = null;
  let earliestJobMs = Number.POSITIVE_INFINITY;
  let latestJobAt: string | null = null;
  let latestJobMs = Number.NEGATIVE_INFINITY;

  for (const job of rawJobs) {
    const createdMs = Date.parse(job.created_at);
    if (!Number.isNaN(createdMs)) {
      if (createdMs < earliestJobMs) {
        earliestJobMs = createdMs;
        earliestJobAt = job.created_at;
      }
      if (createdMs > latestJobMs) {
        latestJobMs = createdMs;
        latestJobAt = job.created_at;
      }
    }

    const ym = getKarachiYearMonth(job.created_at);
    const catId = Number(job.category_id);
    const areaId = Number(job.area_id);
    const isOpen = job.status === "Open" || job.status === "Offers received";
    const isCompleted = job.status === "Completed";
    const isFilled =
      job.status === "Assigned" ||
      job.status === "In progress" ||
      job.status === "Completed";
    const isCancelled =
      job.status === "Cancelled" || job.status === "Expired";
    const isUrgent = job.urgency === "urgent";
    const jobRevenue = isCompleted
      ? acceptedPriceByJobId.get(String(job.id)) ?? 0
      : 0;

    if (isOpen) totalOpenJobs += 1;
    if (isCompleted) totalCompletedJobs += 1;
    if (isFilled) totalFilledJobs += 1;
    totalRevenuePkr += jobRevenue;

    if (ym && catId > 0) {
      const key = `${ym.monthKey}|${catId}`;
      const cur = monthlyMap.get(key) ?? {
        monthKey: ym.monthKey,
        year: ym.year,
        month: ym.month,
        monthLabel: ym.monthLabel,
        categoryId: catId,
        totalJobs: 0,
        openJobs: 0,
        filledJobs: 0,
        completedJobs: 0,
        cancelledJobs: 0,
        urgentJobs: 0,
        completedRevenuePkr: 0,
      };
      cur.totalJobs += 1;
      if (isOpen) cur.openJobs += 1;
      if (isFilled) cur.filledJobs += 1;
      if (isCompleted) cur.completedJobs += 1;
      if (isCancelled) cur.cancelledJobs += 1;
      if (isUrgent) cur.urgentJobs += 1;
      cur.completedRevenuePkr += Math.round(jobRevenue);
      monthlyMap.set(key, cur);
    }

    if (areaId > 0) {
      const aCur = areaStatsMap.get(areaId) ?? {
        totalJobs: 0,
        openJobs: 0,
        completedJobs: 0,
        jobsLast90d: 0,
        completedRevenuePkr: 0,
      };
      aCur.totalJobs += 1;
      if (isOpen) aCur.openJobs += 1;
      if (isCompleted) aCur.completedJobs += 1;
      if (!Number.isNaN(createdMs) && createdMs >= cutoff90dMs) {
        aCur.jobsLast90d += 1;
      }
      aCur.completedRevenuePkr += Math.round(jobRevenue);
      areaStatsMap.set(areaId, aCur);
    }
  }

  // Category supply
  const prosByCat = new Map<number, Set<string>>();
  for (const row of (proSkillsRes.data ?? []) as {
    professional_id: string;
    category_id: number;
  }[]) {
    const pid = String(row.professional_id);
    if (!approvedProMap.has(pid)) continue;
    const catId = Number(row.category_id);
    const set = prosByCat.get(catId) ?? new Set<string>();
    set.add(pid);
    prosByCat.set(catId, set);
  }

  const totalCatSupplyCount = categories.reduce(
    (sum, cat) => sum + (prosByCat.get(cat.id)?.size ?? 0),
    0
  );

  const categorySupply: CategorySupplyRecord[] = categories.map((cat) => {
    const proSet = prosByCat.get(cat.id) ?? new Set<string>();
    let availablePros = 0;
    let priceSum = 0;
    let priceCount = 0;

    for (const pid of proSet) {
      const info = approvedProMap.get(pid);
      if (info?.availability === "available") availablePros += 1;
      if (info?.startingPrice !== null && info?.startingPrice !== undefined) {
        priceSum += info.startingPrice;
        priceCount += 1;
      }
    }

    return {
      categoryId: cat.id,
      approvedPros: proSet.size,
      availablePros,
      supplySharePct:
        totalCatSupplyCount > 0
          ? Number(((proSet.size / totalCatSupplyCount) * 100).toFixed(1))
          : 0,
      avgStartingPrice:
        priceCount > 0 ? Math.round(priceSum / priceCount) : null,
    };
  });

  // Area supply
  const prosByArea = new Map<number, Set<string>>();
  for (const row of (proAreasRes.data ?? []) as {
    professional_id: string;
    area_id: number;
  }[]) {
    const pid = String(row.professional_id);
    if (!approvedProMap.has(pid)) continue;
    const areaId = Number(row.area_id);
    const set = prosByArea.get(areaId) ?? new Set<string>();
    set.add(pid);
    prosByArea.set(areaId, set);
  }

  const totalAreaJobs = rawAreas.reduce(
    (s, a) => s + (areaStatsMap.get(Number(a.id))?.totalJobs ?? 0),
    0
  );
  const totalAreaPros = rawAreas.reduce(
    (s, a) => s + (prosByArea.get(Number(a.id))?.size ?? 0),
    0
  );
  const rawAreaShares = rawAreas.map((a) => {
    const jobs = areaStatsMap.get(Number(a.id))?.totalJobs ?? 0;
    return totalAreaJobs > 0 ? (jobs / totalAreaJobs) * 100 : 0;
  });
  const maxAreaShare =
    rawAreaShares.length > 0 ? Math.max(...rawAreaShares) : 0;

  const areaDemand: AreaMarketRecord[] = rawAreas
    .map((area, idx) => {
      const areaId = Number(area.id);
      const lat =
        area.lat !== null && area.lat !== undefined ? Number(area.lat) : null;
      const lng =
        area.lng !== null && area.lng !== undefined ? Number(area.lng) : null;
      const stats = areaStatsMap.get(areaId);
      const proSet = prosByArea.get(areaId) ?? new Set<string>();
      let availablePros = 0;
      for (const pid of proSet) {
        if (approvedProMap.get(pid)?.availability === "available") {
          availablePros += 1;
        }
      }
      const totalJobs = stats?.totalJobs ?? 0;
      const demandSharePct = Number((rawAreaShares[idx] ?? 0).toFixed(1));
      const supplySharePct =
        totalAreaPros > 0
          ? Number(((proSet.size / totalAreaPros) * 100).toFixed(1))
          : 0;
      return {
        areaId,
        areaName: formatAreaDisplayName(String(area.name), lat, lng),
        lat,
        lng,
        totalJobs,
        openJobs: stats?.openJobs ?? 0,
        completedJobs: stats?.completedJobs ?? 0,
        jobsLast90d: stats?.jobsLast90d ?? 0,
        completedRevenuePkr: stats?.completedRevenuePkr ?? 0,
        approvedPros: proSet.size,
        availablePros,
        demandSharePct,
        supplySharePct,
        demandTier: classifyDemandTier(demandSharePct, maxAreaShare),
        competitionLevel: classifyCompetition(demandSharePct, supplySharePct),
        demandToSupplyRatio: computeDemandRatio(totalJobs, proSet.size),
      };
    })
    .sort(
      (a, b) =>
        b.demandSharePct - a.demandSharePct ||
        b.totalJobs - a.totalJobs ||
        a.areaName.localeCompare(b.areaName)
    );

  const monthlyCategory = Array.from(monthlyMap.values()).sort(
    (a, b) =>
      a.monthKey.localeCompare(b.monthKey) || a.categoryId - b.categoryId
  );
  const distinctMonths = new Set(monthlyCategory.map((m) => m.monthKey));
  const distinctCalMonths = new Set(monthlyCategory.map((m) => m.month));

  const payload: MarketplaceInsightsPayload = {
    mode,
    privacyRedacted: false,
    dataScope,
    generatedAt: new Date().toISOString(),
    earliestJobAt,
    latestJobAt,
    distinctActiveMonths: distinctMonths.size,
    eligibility: {
      hasDemandData: rawJobs.length > 0,
      hasRevenueData: totalRevenuePkr > 0,
      hasForecastHistory: distinctMonths.size >= 3 && rawJobs.length >= 3,
      hasSeasonalHistory: distinctCalMonths.size >= 4 && rawJobs.length >= 4,
    },
    categories,
    monthlyCategory,
    categorySupply,
    areaDemand,
    totals: {
      totalPostedJobs: rawJobs.length,
      totalCompletedJobs,
      totalOpenJobs,
      totalFilledJobs,
      totalRevenuePkr: Math.round(totalRevenuePkr),
      totalApprovedPros: approvedProMap.size,
      totalAvailablePros,
    },
  };

  if (mode === "admin") {
    const nonAdminProfiles = rawProfiles.filter((p) => p.role !== "admin");
    const totalUsers = nonAdminProfiles.length;
    const totalCustomers = nonAdminProfiles.filter(
      (p) => !approvedProMap.has(String(p.id))
    ).length;

    const now = new Date();
    const shiftedNow = new Date(now.getTime() + KARACHI_OFFSET_MS);
    const curYear = shiftedNow.getUTCFullYear();
    const curMonthIdx = shiftedNow.getUTCMonth();

    const growthMap = new Map<string, AdminInsightsGrowthPoint>();
    const growthBuckets: AdminInsightsGrowthPoint[] = [];
    for (let offset = 11; offset >= 0; offset -= 1) {
      const totalM = curYear * 12 + curMonthIdx - offset;
      const y = Math.floor(totalM / 12);
      const mIdx = ((totalM % 12) + 12) % 12;
      const monthKey = `${y}-${String(mIdx + 1).padStart(2, "0")}`;
      const pt: AdminInsightsGrowthPoint = {
        monthKey,
        monthLabel: `${SHORT_MONTHS[mIdx] ?? ""} '${String(y).slice(-2)}`,
        newCustomers: 0,
        newPros: 0,
      };
      growthBuckets.push(pt);
      growthMap.set(monthKey, pt);
    }

    for (const p of nonAdminProfiles) {
      const ym = getKarachiYearMonth(p.created_at);
      if (!ym) continue;
      const pt = growthMap.get(ym.monthKey);
      if (!pt) continue;
      if (approvedProMap.has(String(p.id))) {
        pt.newPros += 1;
      } else {
        pt.newCustomers += 1;
      }
    }

    payload.adminContext = {
      totalUsers,
      totalCustomers,
      totalApprovedPros: approvedProMap.size,
      pendingApplications,
      monthlyUserGrowth: growthBuckets,
    };
  }

  return payload;
}

export async function fetchMarketplaceInsightsForAdmin(
  supabase: SupabaseClient
): Promise<MarketplaceInsightsPayload> {
  const live = await buildInsightsFromTables(supabase, "admin", "full_platform");
  return mergeHistoricalResearchWithLivePayload(live);
}

export async function fetchMarketplaceInsightsForPro(
  supabase: SupabaseClient,
  professionalId: string
): Promise<MarketplaceInsightsPayload> {
  const [rpcRes, mySkillsRes, myAreasRes] = await Promise.all([
    supabase.rpc("get_marketplace_insights_snapshot"),
    supabase
      .from("professional_skills")
      .select("category_id")
      .eq("professional_id", professionalId),
    supabase
      .from("professional_areas")
      .select("area_id")
      .eq("professional_id", professionalId),
  ]);

  let rawPayload: MarketplaceInsightsPayload;

  if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
    rawPayload = mapRpcSnapshot(rpcRes.data as RpcSnapshotShape, "pro");
  } else {
    rawPayload = await buildInsightsFromTables(supabase, "pro", "limited_rls");
  }

  // Blend 10-year Lahore market research baseline (2017–2026) with live ProLink data
  const blendedPayload = mergeHistoricalResearchWithLivePayload(rawPayload);

  // Redact exact platform counts & PKR GMV totals before passing to client
  const payload = redactPlatformNumbersForPro(blendedPayload);

  const catNameById = new Map<number, string>();
  for (const c of payload.categories) {
    catNameById.set(c.id, c.name);
  }

  const myCategoryIds = Array.from(
    new Set(
      ((mySkillsRes.data ?? []) as { category_id: number }[]).map((r) =>
        Number(r.category_id)
      )
    )
  );
  const myAreaIds = Array.from(
    new Set(
      ((myAreasRes.data ?? []) as { area_id: number }[]).map((r) =>
        Number(r.area_id)
      )
    )
  );

  const proContext: ProInsightsContext = {
    myCategoryIds,
    myCategoryNames: myCategoryIds
      .map((id) => catNameById.get(id))
      .filter((name): name is string => Boolean(name)),
    myAreaIds,
  };

  payload.proContext = proContext;
  return payload;
}
