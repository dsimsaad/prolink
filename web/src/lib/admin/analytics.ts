import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdminAnalyticsData,
  AdminAnalyticsRange,
  AdminMonthlyGrowthPoint,
  CategorySupplyDemandPoint,
  JobStatusSlice,
  PlatformGrowthPoint,
} from "@/lib/analytics/types";
import { ANALYTICS_COLORS } from "@/lib/analytics/format";
import {
  computeRevenueSplit,
  PLATFORM_COMMISSION_PCT,
} from "@/lib/revenue/commission";

const DAY_MS = 86_400_000;
const KARACHI_OFFSET_MS = 5 * 60 * 60 * 1000;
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

export function parseAdminAnalyticsRange(
  raw: string | null | undefined
): AdminAnalyticsRange {
  if (raw === "7d" || raw === "30d" || raw === "all") {
    return raw;
  }
  return "30d";
}

function toKarachiDate(date: Date): Date {
  return new Date(date.getTime() + KARACHI_OFFSET_MS);
}

function getKarachiDayStartMs(date: Date): number {
  const k = toKarachiDate(date);
  return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate());
}

function getKarachiWeekStartMs(date: Date): number {
  const k = toKarachiDate(date);
  const dayOfWeek = k.getUTCDay(); // 0=Sun, 1=Mon...
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return (
    Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) -
    daysSinceMonday * DAY_MS
  );
}

function formatDayKeyFromUtcMs(utcMs: number): string {
  const d = new Date(utcMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatShortDayLabelFromUtcMs(utcMs: number): string {
  const d = new Date(utcMs);
  return `${SHORT_MONTHS[d.getUTCMonth()] ?? ""} ${d.getUTCDate()}`;
}

function getKarachiMonthKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const k = toKarachiDate(parsed);
  return `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildLast12MonthBuckets(now: Date): {
  buckets: AdminMonthlyGrowthPoint[];
  byKey: Map<string, AdminMonthlyGrowthPoint>;
} {
  const k = toKarachiDate(now);
  const curYear = k.getUTCFullYear();
  const curMonth = k.getUTCMonth();
  const buckets: AdminMonthlyGrowthPoint[] = [];
  const byKey = new Map<string, AdminMonthlyGrowthPoint>();

  for (let offset = 11; offset >= 0; offset -= 1) {
    const totalM = curYear * 12 + curMonth - offset;
    const year = Math.floor(totalM / 12);
    const monthIdx = ((totalM % 12) + 12) % 12;
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
    const short = SHORT_MONTHS[monthIdx] ?? "";
    const pt: AdminMonthlyGrowthPoint = {
      monthKey,
      monthLabel: short,
      fullLabel: `${short} ${year}`,
      newCustomers: 0,
      newPros: 0,
      newJobs: 0,
      completedJobs: 0,
      gmvPkr: 0,
      platformProfitPkr: 0,
      proPayoutPkr: 0,
    };
    buckets.push(pt);
    byKey.set(monthKey, pt);
  }

  return { buckets, byKey };
}

function buildGrowthBuckets(
  range: AdminAnalyticsRange,
  now: Date,
  earliestMs: number | null
): {
  granularity: "daily" | "weekly";
  buckets: PlatformGrowthPoint[];
  bucketByKey: Map<string, PlatformGrowthPoint>;
} {
  const buckets: PlatformGrowthPoint[] = [];
  const bucketByKey = new Map<string, PlatformGrowthPoint>();

  if (range === "7d") {
    const todayStart = getKarachiDayStartMs(now);
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dayMs = todayStart - offset * DAY_MS;
      const key = formatDayKeyFromUtcMs(dayMs);
      const point: PlatformGrowthPoint = {
        key,
        label: formatShortDayLabelFromUtcMs(dayMs),
        newJobs: 0,
        newUsers: 0,
        newCustomers: 0,
        newPros: 0,
      };
      buckets.push(point);
      bucketByKey.set(key, point);
    }
    return { granularity: "daily", buckets, bucketByKey };
  }

  const currentWeekStart = getKarachiWeekStartMs(now);
  let weekCount = 5; // 30d => 5 weekly buckets

  if (range === "all") {
    if (earliestMs !== null) {
      const earliestWeekStart = getKarachiWeekStartMs(new Date(earliestMs));
      const spanWeeks =
        Math.floor((currentWeekStart - earliestWeekStart) / (7 * DAY_MS)) + 1;
      weekCount = Math.min(12, Math.max(6, spanWeeks));
    } else {
      weekCount = 8;
    }
  }

  for (let offset = weekCount - 1; offset >= 0; offset -= 1) {
    const weekMs = currentWeekStart - offset * 7 * DAY_MS;
    const key = formatDayKeyFromUtcMs(weekMs);
    const point: PlatformGrowthPoint = {
      key,
      label: formatShortDayLabelFromUtcMs(weekMs),
      newJobs: 0,
      newUsers: 0,
      newCustomers: 0,
      newPros: 0,
    };
    buckets.push(point);
    bucketByKey.set(key, point);
  }

  return { granularity: "weekly", buckets, bucketByKey };
}

export async function fetchAdminAnalyticsServer(
  supabase: SupabaseClient,
  range: AdminAnalyticsRange
): Promise<AdminAnalyticsData> {
  const now = new Date();
  const cutoffMs =
    range === "7d"
      ? now.getTime() - 7 * DAY_MS
      : range === "30d"
        ? now.getTime() - 30 * DAY_MS
        : null;

  const isInRange = (iso: string | null | undefined): boolean => {
    if (cutoffMs === null) return true;
    if (!iso) return false;
    const ts = Date.parse(iso);
    return !Number.isNaN(ts) && ts >= cutoffMs;
  };

  const [
    jobsRes,
    offersRes,
    profilesRes,
    proProfilesRes,
    proSkillsRes,
    categoriesRes,
    reportsRes,
  ] = await Promise.all([
    supabase
      .from("jobs")
      .select(
        "id, status, category_id, assigned_professional_id, created_at, updated_at"
      ),
    supabase
      .from("offers")
      .select("job_id, professional_id, price, status, created_at"),
    supabase
      .from("profiles")
      .select("id, role, is_suspended, created_at"),
    supabase
      .from("professional_profiles")
      .select("profile_id, status, verified"),
    supabase
      .from("professional_skills")
      .select("professional_id, category_id"),
    supabase
      .from("categories")
      .select("id, name, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("reports")
      .select("id, status")
      .eq("status", "open"),
  ]);

  const allJobs = (jobsRes.data ?? []) as {
    id: string;
    status: string;
    category_id: number;
    assigned_professional_id: string | null;
    created_at: string;
    updated_at: string;
  }[];

  const allOffers = (offersRes.data ?? []) as {
    job_id: string;
    professional_id: string;
    price: number | string;
    status: string;
    created_at: string;
  }[];

  let profiles = (profilesRes.data ?? []) as {
    id: string;
    role: string;
    is_suspended?: boolean | null;
    created_at: string;
  }[];

  if (profilesRes.error) {
    const fallbackProfiles = await supabase
      .from("profiles")
      .select("id, role, created_at");
    profiles = ((fallbackProfiles.data ?? []) as {
      id: string;
      role: string;
      created_at: string;
    }[]).map((p) => ({ ...p, is_suspended: false }));
  }

  const proProfiles = (proProfilesRes.data ?? []) as {
    profile_id: string;
    status: string;
    verified: boolean;
  }[];

  const proSkills = (proSkillsRes.data ?? []) as {
    professional_id: string;
    category_id: number;
  }[];

  const categories = (categoriesRes.data ?? []) as {
    id: number;
    name: string;
    is_active: boolean;
  }[];

  const openReportsCount = reportsRes.error ? 0 : (reportsRes.data ?? []).length;

  // Map accepted offer price by job_id and compute offer activity in range
  const acceptedPriceByJobId = new Map<string, number>();
  const activeQuotingPros = new Set<string>();
  const offersCountByJobInRange = new Map<string, number>();

  for (const offer of allOffers) {
    if (offer.status === "accepted") {
      const jobId = String(offer.job_id);
      const price = Number(offer.price ?? 0);
      acceptedPriceByJobId.set(
        jobId,
        Math.max(acceptedPriceByJobId.get(jobId) ?? 0, price)
      );
    }
    if (isInRange(offer.created_at)) {
      activeQuotingPros.add(String(offer.professional_id));
      const jid = String(offer.job_id);
      offersCountByJobInRange.set(
        jid,
        (offersCountByJobInRange.get(jid) ?? 0) + 1
      );
    }
  }

  // Filter jobs by selected range
  const allPostedJobs = allJobs.filter((j) => j.status !== "Draft");
  const jobsInRange = allJobs.filter((j) => isInRange(j.created_at));
  const postedJobsInRange = jobsInRange.filter((j) => j.status !== "Draft");

  // 1. Total GMV (PKR), Platform Profit (10%), Fill Rate, Completion Rate & Category breakdown in range
  let totalGmvPkr = 0;
  let totalPlatformProfitPkr = 0;
  let totalProPayoutPkr = 0;
  let completedJobsCount = 0;
  let filledJobsCount = 0;

  let openStatusCount = 0;
  let inProgressStatusCount = 0;
  let completedStatusCount = 0;
  let cancelledStatusCount = 0;

  const openJobsByCategory = new Map<number, number>();
  const totalJobsByCategory = new Map<number, number>();
  const completedJobsByCategory = new Map<number, number>();
  const gmvByCategory = new Map<number, number>();
  const platformProfitByCategory = new Map<number, number>();
  const proPayoutByCategory = new Map<number, number>();

  for (const job of postedJobsInRange) {
    const status = job.status;
    const catId = Number(job.category_id);
    totalJobsByCategory.set(catId, (totalJobsByCategory.get(catId) ?? 0) + 1);

    if (status === "Open" || status === "Offers received") {
      openStatusCount += 1;
      openJobsByCategory.set(catId, (openJobsByCategory.get(catId) ?? 0) + 1);
    } else if (
      status === "Assigned" ||
      status === "In progress" ||
      status === "Disputed"
    ) {
      inProgressStatusCount += 1;
      if (status === "Assigned" || status === "In progress") {
        filledJobsCount += 1;
      }
    } else if (status === "Completed") {
      completedStatusCount += 1;
      completedJobsCount += 1;
      filledJobsCount += 1;
      const split = computeRevenueSplit(
        acceptedPriceByJobId.get(String(job.id)) ?? 0
      );
      totalGmvPkr += split.grossPkr;
      totalPlatformProfitPkr += split.platformFeePkr;
      totalProPayoutPkr += split.netProfitPkr;
      completedJobsByCategory.set(
        catId,
        (completedJobsByCategory.get(catId) ?? 0) + 1
      );
      gmvByCategory.set(catId, (gmvByCategory.get(catId) ?? 0) + split.grossPkr);
      platformProfitByCategory.set(
        catId,
        (platformProfitByCategory.get(catId) ?? 0) + split.platformFeePkr
      );
      proPayoutByCategory.set(
        catId,
        (proPayoutByCategory.get(catId) ?? 0) + split.netProfitPkr
      );
    } else if (status === "Cancelled" || status === "Expired") {
      cancelledStatusCount += 1;
    }
  }

  const postedJobsCount = postedJobsInRange.length;
  const jobFillRatePct =
    postedJobsCount > 0
      ? Math.round((filledJobsCount / postedJobsCount) * 100)
      : 0;
  const completionRatePct =
    postedJobsCount > 0
      ? Math.round((completedJobsCount / postedJobsCount) * 100)
      : 0;
  const avgJobValuePkr =
    completedJobsCount > 0 ? Math.round(totalGmvPkr / completedJobsCount) : 0;
  const avgPlatformProfitPerJobPkr =
    completedJobsCount > 0
      ? Math.round(totalPlatformProfitPkr / completedJobsCount)
      : 0;

  let totalOffersOnPostedInRange = 0;
  for (const job of postedJobsInRange) {
    totalOffersOnPostedInRange +=
      offersCountByJobInRange.get(String(job.id)) ?? 0;
  }
  const avgOffersPerJob =
    postedJobsCount > 0
      ? Number((totalOffersOnPostedInRange / postedJobsCount).toFixed(1))
      : 0;

  // 2. Users Split (Verified Pros vs. Active Customers) & Pending Actions
  const suspendedUserIds = new Set<string>();
  for (const profile of profiles) {
    if (profile.is_suspended) {
      suspendedUserIds.add(String(profile.id));
    }
  }

  const verifiedProIds = new Set<string>();
  let pendingVerificationsCount = 0;

  for (const pp of proProfiles) {
    if (
      pp.status === "approved" &&
      !suspendedUserIds.has(String(pp.profile_id))
    ) {
      verifiedProIds.add(String(pp.profile_id));
    } else if (pp.status === "pending") {
      pendingVerificationsCount += 1;
    }
  }

  let newUsersInRange = 0;
  let newCustomersInRange = 0;
  let newProsInRange = 0;

  for (const profile of profiles) {
    if (profile.role !== "admin" && isInRange(profile.created_at)) {
      newUsersInRange += 1;
      if (verifiedProIds.has(String(profile.id))) {
        newProsInRange += 1;
      } else {
        newCustomersInRange += 1;
      }
    }
  }

  const verifiedProsCount = verifiedProIds.size;
  const activeCustomersCount = profiles.filter(
    (p) =>
      p.role !== "admin" &&
      !p.is_suspended &&
      !verifiedProIds.has(String(p.id))
  ).length;

  const disputedJobsCount = allJobs.filter(
    (j) => j.status === "Disputed"
  ).length;
  const pendingActionsCount =
    pendingVerificationsCount + disputedJobsCount + openReportsCount;

  // 3. Platform Growth Trend (new jobs posted & new user signups split by customer/pro)
  let earliestMs: number | null = null;
  if (range === "all") {
    for (const j of allPostedJobs) {
      const ts = Date.parse(j.created_at);
      if (!Number.isNaN(ts) && (earliestMs === null || ts < earliestMs)) {
        earliestMs = ts;
      }
    }
    for (const p of profiles) {
      if (p.role === "admin") continue;
      const ts = Date.parse(p.created_at);
      if (!Number.isNaN(ts) && (earliestMs === null || ts < earliestMs)) {
        earliestMs = ts;
      }
    }
  }

  const {
    granularity: growthTrendGranularity,
    buckets: growthTrend,
    bucketByKey,
  } = buildGrowthBuckets(range, now, earliestMs);

  const getBucketKey = (iso: string): string | null => {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return null;
    const ms =
      growthTrendGranularity === "daily"
        ? getKarachiDayStartMs(parsed)
        : getKarachiWeekStartMs(parsed);
    return formatDayKeyFromUtcMs(ms);
  };

  for (const job of postedJobsInRange) {
    const key = getBucketKey(job.created_at);
    if (key) {
      const point = bucketByKey.get(key);
      if (point) point.newJobs += 1;
    }
  }

  for (const profile of profiles) {
    if (profile.role === "admin" || !isInRange(profile.created_at)) continue;
    const key = getBucketKey(profile.created_at);
    if (key) {
      const point = bucketByKey.get(key);
      if (point) {
        point.newUsers += 1;
        if (verifiedProIds.has(String(profile.id))) {
          point.newPros += 1;
        } else {
          point.newCustomers += 1;
        }
      }
    }
  }

  // 4. 12-Month Growth, Job Completion & Revenue (GMV) Trend
  const { buckets: monthlyGrowth, byKey: monthlyByKey } =
    buildLast12MonthBuckets(now);

  for (const profile of profiles) {
    if (profile.role === "admin") continue;
    const mk = getKarachiMonthKey(profile.created_at);
    if (!mk) continue;
    const pt = monthlyByKey.get(mk);
    if (!pt) continue;
    if (verifiedProIds.has(String(profile.id))) {
      pt.newPros += 1;
    } else {
      pt.newCustomers += 1;
    }
  }

  for (const job of allPostedJobs) {
    const createdMk = getKarachiMonthKey(job.created_at);
    if (createdMk) {
      const pt = monthlyByKey.get(createdMk);
      if (pt) pt.newJobs += 1;
    }
    if (job.status === "Completed") {
      const compMk = getKarachiMonthKey(job.updated_at ?? job.created_at);
      if (compMk) {
        const pt = monthlyByKey.get(compMk);
        if (pt) {
          const split = computeRevenueSplit(
            acceptedPriceByJobId.get(String(job.id)) ?? 0
          );
          pt.completedJobs += 1;
          pt.gmvPkr += split.grossPkr;
          pt.platformProfitPkr += split.platformFeePkr;
          pt.proPayoutPkr += split.netProfitPkr;
        }
      }
    }
  }

  // 5. Supply vs. Demand & Category Activity
  const verifiedProsByCategory = new Map<number, Set<string>>();
  for (const skill of proSkills) {
    const proId = String(skill.professional_id);
    if (!verifiedProIds.has(proId)) continue;
    const catId = Number(skill.category_id);
    const set = verifiedProsByCategory.get(catId) ?? new Set<string>();
    set.add(proId);
    verifiedProsByCategory.set(catId, set);
  }

  const supplyVsDemand: CategorySupplyDemandPoint[] = categories
    .map((cat) => {
      const catId = Number(cat.id);
      return {
        categoryId: catId,
        categoryName: String(cat.name),
        openJobs: openJobsByCategory.get(catId) ?? 0,
        totalJobs: totalJobsByCategory.get(catId) ?? 0,
        completedJobs: completedJobsByCategory.get(catId) ?? 0,
        verifiedPros: verifiedProsByCategory.get(catId)?.size ?? 0,
        gmvPkr: Math.round(gmvByCategory.get(catId) ?? 0),
        platformProfitPkr: Math.round(platformProfitByCategory.get(catId) ?? 0),
        proPayoutPkr: Math.round(proPayoutByCategory.get(catId) ?? 0),
      };
    })
    .filter(
      (row) => row.totalJobs > 0 || row.openJobs > 0 || row.verifiedPros > 0
    )
    .sort(
      (a, b) =>
        b.totalJobs + b.verifiedPros - (a.totalJobs + a.verifiedPros) ||
        a.categoryName.localeCompare(b.categoryName)
    )
    .slice(0, 8);

  // 6. Job Status Breakdown (harmonized ProLink brand palette)
  const jobStatusBreakdown: JobStatusSlice[] = [
    {
      status: "Open",
      count: openStatusCount,
      color: ANALYTICS_COLORS.primary,
    },
    {
      status: "In Progress",
      count: inProgressStatusCount,
      color: ANALYTICS_COLORS.amber,
    },
    {
      status: "Completed",
      count: completedStatusCount,
      color: ANALYTICS_COLORS.teal,
    },
    {
      status: "Cancelled",
      count: cancelledStatusCount,
      color: ANALYTICS_COLORS.neutral,
    },
  ];

  const totalJobsInBreakdown =
    openStatusCount +
    inProgressStatusCount +
    completedStatusCount +
    cancelledStatusCount;

  return {
    range,
    commissionRatePct: PLATFORM_COMMISSION_PCT,
    totalGmvPkr: Math.round(totalGmvPkr),
    platformProfitPkr: Math.round(totalPlatformProfitPkr),
    proPayoutPkr: Math.round(totalProPayoutPkr),
    avgJobValuePkr,
    avgPlatformProfitPerJobPkr,
    completedJobsCount,
    jobFillRatePct,
    completionRatePct,
    filledJobsCount,
    postedJobsCount,
    verifiedProsCount,
    activeCustomersCount,
    newUsersInRange,
    newCustomersInRange,
    newProsInRange,
    activeQuotingProsCount: activeQuotingPros.size,
    avgOffersPerJob,
    pendingVerificationsCount,
    disputedJobsCount,
    openReportsCount,
    pendingActionsCount,
    growthTrendGranularity,
    growthTrend,
    monthlyGrowth,
    supplyVsDemand,
    jobStatusBreakdown,
    totalJobsInBreakdown,
  };
}
