import { getServerSupabase } from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import type {
  MonthlyEarningsPoint,
  OfferFunnelStage,
  ProAnalyticsData,
  ProCategoryBreakdownItem,
  ProJobOutcomeSlice,
} from "@/lib/analytics/types";
import {
  ANALYTICS_COLORS,
  getSeriesColor,
} from "@/lib/analytics/format";
import {
  computeRevenueSplit,
  PLATFORM_COMMISSION_PCT,
} from "@/lib/revenue/commission";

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

export interface AnalyticsOfferInput {
  id: string;
  job_id: string;
  price: number | string;
  status: string;
  created_at: string;
}

export interface AnalyticsJobInput {
  id: string;
  category_id: number | null;
  status: string;
  professional_marked_done_at: string | null;
  updated_at: string;
  created_at: string;
}

export interface AnalyticsReviewInput {
  rating: number | string;
}

function getKarachiYearMonth(date: Date): { year: number; month: number } {
  const shifted = new Date(date.getTime() + KARACHI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed
  };
}

function formatMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

function buildLastNMonthBuckets(now: Date, months: number): MonthlyEarningsPoint[] {
  const { year: curYear, month: curMonth } = getKarachiYearMonth(now);
  const buckets: MonthlyEarningsPoint[] = [];

  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const totalMonths = curYear * 12 + curMonth - offset;
    const year = Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12;
    const short = SHORT_MONTHS[month] ?? "";
    buckets.push({
      monthKey: formatMonthKey(year, month),
      monthLabel: short,
      fullLabel: `${short} ${year}`,
      earningsPkr: 0,
      platformFeePkr: 0,
      netProfitPkr: 0,
      completedJobs: 0,
      offersSent: 0,
      cancelledJobs: 0,
    });
  }

  return buckets;
}

export function computeProfessionalAnalyticsFromData(args: {
  offers: AnalyticsOfferInput[];
  jobs: AnalyticsJobInput[];
  reviews: AnalyticsReviewInput[];
  categoryMap: Map<number, string>;
}): ProAnalyticsData {
  const { offers: rawOffers, jobs: rawJobs, reviews: rawReviews, categoryMap } = args;

  const monthlyTrend = buildLastNMonthBuckets(new Date(), 12);
  const bucketByKey = new Map<string, MonthlyEarningsPoint>();
  for (const bucket of monthlyTrend) {
    bucketByKey.set(bucket.monthKey, bucket);
  }

  const offersSent = rawOffers.length;
  const acceptedOfferPriceByJobId = new Map<string, number>();
  let offersAccepted = 0;

  for (const offer of rawOffers) {
    if (offer.status === "accepted") {
      offersAccepted += 1;
      acceptedOfferPriceByJobId.set(
        String(offer.job_id),
        Number(offer.price ?? 0)
      );
    }

    const parsedOffer = new Date(offer.created_at);
    if (!Number.isNaN(parsedOffer.getTime())) {
      const { year, month } = getKarachiYearMonth(parsedOffer);
      const bucket = bucketByKey.get(formatMonthKey(year, month));
      if (bucket) {
        bucket.offersSent += 1;
      }
    }
  }

  const offerWinRatePct =
    offersSent > 0 ? Math.round((offersAccepted / offersSent) * 100) : 0;

  let totalEarningsPkr = 0;
  let totalPlatformFeePkr = 0;
  let totalNetProfitPkr = 0;
  let pendingEarningsPkr = 0;
  let pendingPlatformFeePkr = 0;
  let pendingNetProfitPkr = 0;
  let completedJobs = 0;
  let activeJobs = 0;
  let cancelledJobs = 0;
  let disputedJobs = 0;

  const categoryStats = new Map<
    number,
    {
      completedJobs: number;
      earningsPkr: number;
      platformFeePkr: number;
      netProfitPkr: number;
    }
  >();

  for (const job of rawJobs) {
    const status = job.status;
    if (status === "Assigned" || status === "In progress") {
      activeJobs += 1;
      const pendingSplit = computeRevenueSplit(
        acceptedOfferPriceByJobId.get(String(job.id)) ?? 0
      );
      pendingEarningsPkr += pendingSplit.grossPkr;
      pendingPlatformFeePkr += pendingSplit.platformFeePkr;
      pendingNetProfitPkr += pendingSplit.netProfitPkr;
      continue;
    }

    if (status === "Cancelled" || status === "Expired") {
      cancelledJobs += 1;
      const parsed = new Date(job.updated_at ?? job.created_at);
      if (!Number.isNaN(parsed.getTime())) {
        const { year, month } = getKarachiYearMonth(parsed);
        const bucket = bucketByKey.get(formatMonthKey(year, month));
        if (bucket) {
          bucket.cancelledJobs += 1;
        }
      }
      continue;
    }

    if (status === "Disputed") {
      disputedJobs += 1;
      continue;
    }

    if (status === "Completed") {
      completedJobs += 1;
      const split = computeRevenueSplit(
        acceptedOfferPriceByJobId.get(String(job.id)) ?? 0
      );
      totalEarningsPkr += split.grossPkr;
      totalPlatformFeePkr += split.platformFeePkr;
      totalNetProfitPkr += split.netProfitPkr;

      const catId = Number(job.category_id ?? 0);
      if (catId > 0) {
        const cur = categoryStats.get(catId) ?? {
          completedJobs: 0,
          earningsPkr: 0,
          platformFeePkr: 0,
          netProfitPkr: 0,
        };
        cur.completedJobs += 1;
        cur.earningsPkr += split.grossPkr;
        cur.platformFeePkr += split.platformFeePkr;
        cur.netProfitPkr += split.netProfitPkr;
        categoryStats.set(catId, cur);
      }

      const completedIso =
        job.professional_marked_done_at ?? job.updated_at ?? job.created_at;
      const parsed = new Date(completedIso);
      if (!Number.isNaN(parsed.getTime())) {
        const { year, month } = getKarachiYearMonth(parsed);
        const bucket = bucketByKey.get(formatMonthKey(year, month));
        if (bucket) {
          bucket.completedJobs += 1;
          bucket.earningsPkr += split.grossPkr;
          bucket.platformFeePkr += split.platformFeePkr;
          bucket.netProfitPkr += split.netProfitPkr;
        }
      }
    }
  }

  const avgEarningsPerJobPkr =
    completedJobs > 0 ? Math.round(totalEarningsPkr / completedJobs) : 0;
  const avgNetProfitPerJobPkr =
    completedJobs > 0 ? Math.round(totalNetProfitPkr / completedJobs) : 0;

  const resolvedTotal = completedJobs + cancelledJobs + disputedJobs;
  const completionRatePct =
    resolvedTotal > 0 ? Math.round((completedJobs / resolvedTotal) * 100) : 0;
  const cancellationRatePct =
    resolvedTotal > 0 ? Math.round((cancelledJobs / resolvedTotal) * 100) : 0;

  const serviceDistribution: ProCategoryBreakdownItem[] = Array.from(
    categoryStats.entries()
  )
    .sort(
      (a, b) =>
        b[1].completedJobs - a[1].completedJobs ||
        b[1].earningsPkr - a[1].earningsPkr
    )
    .map(([catId, stats], idx) => ({
      categoryId: catId,
      categoryName: categoryMap.get(catId) ?? `Category #${catId}`,
      completedJobs: stats.completedJobs,
      sharePct:
        completedJobs > 0
          ? Math.round((stats.completedJobs / completedJobs) * 100)
          : 0,
      earningsPkr: Math.round(stats.earningsPkr),
      platformFeePkr: Math.round(stats.platformFeePkr),
      netProfitPkr: Math.round(stats.netProfitPkr),
      avgEarningsPkr:
        stats.completedJobs > 0
          ? Math.round(stats.earningsPkr / stats.completedJobs)
          : 0,
      color: getSeriesColor(idx),
    }));

  const totalAssignedOutcomes =
    completedJobs + activeJobs + cancelledJobs + disputedJobs;
  const pctOfAssigned = (n: number) =>
    totalAssignedOutcomes > 0
      ? Math.round((n / totalAssignedOutcomes) * 100)
      : 0;

  const jobOutcomes: ProJobOutcomeSlice[] = [
    {
      status: "Completed",
      count: completedJobs,
      pct: pctOfAssigned(completedJobs),
      color: ANALYTICS_COLORS.primary,
    },
    {
      status: "Active",
      count: activeJobs,
      pct: pctOfAssigned(activeJobs),
      color: ANALYTICS_COLORS.sky,
    },
    {
      status: "Cancelled",
      count: cancelledJobs,
      pct: pctOfAssigned(cancelledJobs),
      color: ANALYTICS_COLORS.neutral,
    },
    {
      status: "Disputed",
      count: disputedJobs,
      pct: pctOfAssigned(disputedJobs),
      color: ANALYTICS_COLORS.rose,
    },
  ];

  // Determine peak active month (by completed jobs, breaking ties with offersSent then earnings)
  let mostActiveMonth: ProAnalyticsData["mostActiveMonth"] = null;
  for (const bucket of monthlyTrend) {
    if (
      bucket.completedJobs === 0 &&
      bucket.offersSent === 0 &&
      bucket.earningsPkr === 0
    ) {
      continue;
    }
    if (
      !mostActiveMonth ||
      bucket.completedJobs > mostActiveMonth.completedJobs ||
      (bucket.completedJobs === mostActiveMonth.completedJobs &&
        bucket.offersSent > mostActiveMonth.offersSent) ||
      (bucket.completedJobs === mostActiveMonth.completedJobs &&
        bucket.offersSent === mostActiveMonth.offersSent &&
        bucket.earningsPkr > mostActiveMonth.earningsPkr)
    ) {
      mostActiveMonth = {
        fullLabel: bucket.fullLabel,
        completedJobs: bucket.completedJobs,
        offersSent: bucket.offersSent,
        earningsPkr: Math.round(bucket.earningsPkr),
      };
    }
  }

  const reviewCount = rawReviews.length;
  let averageRating: number | null = null;
  if (reviewCount > 0) {
    const ratingSum = rawReviews.reduce(
      (sum, row) => sum + Number(row.rating ?? 0),
      0
    );
    averageRating = Number((ratingSum / reviewCount).toFixed(1));
  }

  const hiredCount = Math.max(offersAccepted, completedJobs);
  const funnelBase = Math.max(offersSent, hiredCount);

  const offerFunnel: OfferFunnelStage[] = [
    {
      stage: "Offers Sent",
      count: offersSent,
      conversionPct: offersSent > 0 ? 100 : 0,
      fill: ANALYTICS_COLORS.primary,
    },
    {
      stage: "Hired",
      count: hiredCount,
      conversionPct:
        funnelBase > 0 ? Math.round((hiredCount / funnelBase) * 100) : 0,
      fill: ANALYTICS_COLORS.amber,
    },
    {
      stage: "Completed",
      count: completedJobs,
      conversionPct:
        funnelBase > 0 ? Math.round((completedJobs / funnelBase) * 100) : 0,
      fill: ANALYTICS_COLORS.teal,
    },
  ];

  return {
    commissionRatePct: PLATFORM_COMMISSION_PCT,
    totalEarningsPkr: Math.round(totalEarningsPkr),
    totalRevenuePkr: Math.round(totalEarningsPkr),
    platformFeePkr: Math.round(totalPlatformFeePkr),
    netProfitPkr: Math.round(totalNetProfitPkr),
    pendingEarningsPkr: Math.round(pendingEarningsPkr),
    pendingPlatformFeePkr: Math.round(pendingPlatformFeePkr),
    pendingNetProfitPkr: Math.round(pendingNetProfitPkr),
    avgEarningsPerJobPkr,
    avgNetProfitPerJobPkr,
    offersSent,
    offersAccepted,
    offerWinRatePct,
    completedJobs,
    activeJobs,
    cancelledJobs,
    disputedJobs,
    completionRatePct,
    cancellationRatePct,
    averageRating,
    reviewCount,
    monthlyTrend,
    serviceDistribution,
    jobOutcomes,
    offerFunnel,
    mostActiveMonth,
  };
}

export async function fetchProfessionalAnalytics(
  professionalId: string
): Promise<ProAnalyticsData> {
  const [supabase, { categoryMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  const [offersRes, jobsRes, reviewsRes] = await Promise.all([
    supabase
      .from("offers")
      .select("id, job_id, price, status, created_at")
      .eq("professional_id", professionalId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("jobs")
      .select(
        "id, category_id, status, professional_marked_done_at, updated_at, created_at"
      )
      .eq("assigned_professional_id", professionalId)
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase
      .from("reviews")
      .select("rating")
      .eq("professional_id", professionalId)
      .limit(500),
  ]);

  return computeProfessionalAnalyticsFromData({
    offers: (offersRes.data ?? []) as AnalyticsOfferInput[],
    jobs: (jobsRes.data ?? []) as AnalyticsJobInput[],
    reviews: (reviewsRes.data ?? []) as AnalyticsReviewInput[],
    categoryMap,
  });
}
