import type {
  MonthlyEarningsPoint,
  OfferFunnelStage,
  ProAnalyticsData,
  ProCategoryBreakdownItem,
  ProJobOutcomeSlice,
} from "@/lib/analytics/types";
import { ANALYTICS_COLORS, getSeriesColor } from "@/lib/analytics/format";
import {
  computeRevenueSplit,
  PLATFORM_COMMISSION_PCT,
} from "@/lib/revenue/commission";
import type {
  ProfessionalAssignedJobRow,
  ProfessionalOfferRow,
} from "@/lib/pro/types";

export type ProOverviewPeriod = "monthly" | "yearly" | "lifetime";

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

function getKarachiDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const shifted = new Date(date.getTime() + KARACHI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-indexed
    day: shifted.getUTCDate(), // 1-indexed
  };
}

function formatMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

function buildLastNMonthBuckets(
  now: Date,
  months: number
): MonthlyEarningsPoint[] {
  const { year: curYear, month: curMonth } = getKarachiDateParts(now);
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
  const {
    offers: rawOffers,
    jobs: rawJobs,
    reviews: rawReviews,
    categoryMap,
  } = args;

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
      const { year, month } = getKarachiDateParts(parsedOffer);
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
        const { year, month } = getKarachiDateParts(parsed);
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
        const { year, month } = getKarachiDateParts(parsed);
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

export function computeProOverviewAnalyticsForPeriod(args: {
  period: ProOverviewPeriod;
  offers: ProfessionalOfferRow[];
  assignedJobs: ProfessionalAssignedJobRow[];
  fallbackAnalytics: ProAnalyticsData;
  now?: Date;
}): ProAnalyticsData {
  const { period, offers, assignedJobs, fallbackAnalytics, now } = args;
  const nowDate = now ?? new Date();
  const { year: curYear, month: curMonth } = getKarachiDateParts(nowDate);

  // Build accepted offer lookup across ALL offers so jobs accepted earlier
  // and completed in the selected period retain their agreed offer price.
  const acceptedOfferPriceByJobId = new Map<string, number>();
  for (const offer of offers) {
    if (offer.status === "accepted") {
      acceptedOfferPriceByJobId.set(
        String(offer.job_id),
        Number(offer.price ?? 0)
      );
    }
  }

  const trendBuckets: MonthlyEarningsPoint[] = [];
  const bucketByKey = new Map<string, MonthlyEarningsPoint>();

  let resolveBucketKey: (date: Date) => string | null;

  if (period === "monthly") {
    const daysInMonth = new Date(
      Date.UTC(curYear, curMonth + 1, 0)
    ).getUTCDate();
    const monthShort = SHORT_MONTHS[curMonth] ?? "";
    const ranges: Array<[number, number]> = [
      [1, 7],
      [8, 14],
      [15, 21],
      [22, Math.min(28, daysInMonth)],
    ];
    if (daysInMonth > 28) {
      ranges.push([29, daysInMonth]);
    }

    ranges.forEach(([startDay, endDay], idx) => {
      const weekNum = idx + 1;
      const key = `wk-${weekNum}`;
      const dayLabel =
        startDay === endDay ? `${startDay}` : `${startDay}–${endDay}`;
      const bucket: MonthlyEarningsPoint = {
        monthKey: key,
        monthLabel: `Wk ${weekNum}`,
        fullLabel: `${monthShort} ${dayLabel}, ${curYear}`,
        earningsPkr: 0,
        platformFeePkr: 0,
        netProfitPkr: 0,
        completedJobs: 0,
        offersSent: 0,
        cancelledJobs: 0,
      };
      trendBuckets.push(bucket);
      bucketByKey.set(key, bucket);
    });

    resolveBucketKey = (date: Date) => {
      const { year, month, day } = getKarachiDateParts(date);
      if (year !== curYear || month !== curMonth) return null;
      return `wk-${Math.min(5, Math.floor((day - 1) / 7) + 1)}`;
    };
  } else if (period === "yearly") {
    for (let m = 0; m < 12; m += 1) {
      const short = SHORT_MONTHS[m] ?? "";
      const key = formatMonthKey(curYear, m);
      const bucket: MonthlyEarningsPoint = {
        monthKey: key,
        monthLabel: short,
        fullLabel: `${short} ${curYear}`,
        earningsPkr: 0,
        platformFeePkr: 0,
        netProfitPkr: 0,
        completedJobs: 0,
        offersSent: 0,
        cancelledJobs: 0,
      };
      trendBuckets.push(bucket);
      bucketByKey.set(key, bucket);
    }

    resolveBucketKey = (date: Date) => {
      const { year, month } = getKarachiDateParts(date);
      if (year !== curYear) return null;
      return formatMonthKey(year, month);
    };
  } else {
    let minYear: number | null = null;
    let maxYear: number | null = null;

    const considerIso = (iso: string | null | undefined) => {
      if (!iso) return;
      const parsed = new Date(iso);
      if (Number.isNaN(parsed.getTime())) return;
      const { year } = getKarachiDateParts(parsed);
      minYear = minYear === null ? year : Math.min(minYear, year);
      maxYear = maxYear === null ? year : Math.max(maxYear, year);
    };

    for (const offer of offers) {
      considerIso(offer.created_at);
    }
    for (const job of assignedJobs) {
      considerIso(
        job.professional_marked_done_at ?? job.updated_at ?? job.created_at
      );
      considerIso(job.updated_at ?? job.created_at);
    }

    const startYear =
      minYear !== null ? Math.min(minYear, curYear - 2) : curYear - 2;
    const endYear =
      maxYear !== null ? Math.max(maxYear, curYear) : curYear;

    for (let y = startYear; y <= endYear; y += 1) {
      const key = String(y);
      const bucket: MonthlyEarningsPoint = {
        monthKey: key,
        monthLabel: key,
        fullLabel: key,
        earningsPkr: 0,
        platformFeePkr: 0,
        netProfitPkr: 0,
        completedJobs: 0,
        offersSent: 0,
        cancelledJobs: 0,
      };
      trendBuckets.push(bucket);
      bucketByKey.set(key, bucket);
    }

    resolveBucketKey = (date: Date) => {
      const { year } = getKarachiDateParts(date);
      return String(year);
    };
  }

  let offersSent = 0;
  let offersAccepted = 0;

  for (const offer of offers) {
    const parsedOffer = new Date(offer.created_at);
    const isValidDate = !Number.isNaN(parsedOffer.getTime());
    const bucketKey = isValidDate ? resolveBucketKey(parsedOffer) : null;

    if (period === "lifetime" || bucketKey !== null) {
      offersSent += 1;
      if (offer.status === "accepted") {
        offersAccepted += 1;
      }
      if (bucketKey !== null) {
        const bucket = bucketByKey.get(bucketKey);
        if (bucket) {
          bucket.offersSent += 1;
        }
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
      categoryName: string;
      completedJobs: number;
      earningsPkr: number;
      platformFeePkr: number;
      netProfitPkr: number;
    }
  >();

  for (const job of assignedJobs) {
    const offerPrice = acceptedOfferPriceByJobId.get(String(job.id));
    const grossPrice =
      offerPrice !== undefined && offerPrice > 0
        ? offerPrice
        : Number(job.agreed_price ?? 0);

    if (job.status === "Assigned" || job.status === "In progress") {
      // Active jobs represent live ongoing work regardless of period selection.
      activeJobs += 1;
      const pendingSplit = computeRevenueSplit(grossPrice);
      pendingEarningsPkr += pendingSplit.grossPkr;
      pendingPlatformFeePkr += pendingSplit.platformFeePkr;
      pendingNetProfitPkr += pendingSplit.netProfitPkr;
      continue;
    }

    if (job.status === "Cancelled" || job.status === "Expired") {
      const parsed = new Date(job.updated_at ?? job.created_at);
      const isValidDate = !Number.isNaN(parsed.getTime());
      const bucketKey = isValidDate ? resolveBucketKey(parsed) : null;

      if (period === "lifetime" || bucketKey !== null) {
        cancelledJobs += 1;
        if (bucketKey !== null) {
          const bucket = bucketByKey.get(bucketKey);
          if (bucket) {
            bucket.cancelledJobs += 1;
          }
        }
      }
      continue;
    }

    if (job.status === "Disputed") {
      const parsed = new Date(job.updated_at ?? job.created_at);
      const isValidDate = !Number.isNaN(parsed.getTime());
      const bucketKey = isValidDate ? resolveBucketKey(parsed) : null;

      if (period === "lifetime" || bucketKey !== null) {
        disputedJobs += 1;
      }
      continue;
    }

    if (job.status === "Completed") {
      const completedIso =
        job.professional_marked_done_at ?? job.updated_at ?? job.created_at;
      const parsed = new Date(completedIso);
      const isValidDate = !Number.isNaN(parsed.getTime());
      const bucketKey = isValidDate ? resolveBucketKey(parsed) : null;

      if (period === "lifetime" || bucketKey !== null) {
        completedJobs += 1;
        const split = computeRevenueSplit(grossPrice);
        totalEarningsPkr += split.grossPkr;
        totalPlatformFeePkr += split.platformFeePkr;
        totalNetProfitPkr += split.netProfitPkr;

        const catId = Number(job.category_id ?? 0);
        if (catId > 0) {
          const cur = categoryStats.get(catId) ?? {
            categoryName: job.category_name || `Category #${catId}`,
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

        if (bucketKey !== null) {
          const bucket = bucketByKey.get(bucketKey);
          if (bucket) {
            bucket.completedJobs += 1;
            bucket.earningsPkr += split.grossPkr;
            bucket.platformFeePkr += split.platformFeePkr;
            bucket.netProfitPkr += split.netProfitPkr;
          }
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
      categoryName: stats.categoryName,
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

  let mostActiveMonth: ProAnalyticsData["mostActiveMonth"] = null;
  for (const bucket of trendBuckets) {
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
    averageRating: fallbackAnalytics.averageRating,
    reviewCount: fallbackAnalytics.reviewCount,
    monthlyTrend: trendBuckets,
    serviceDistribution,
    jobOutcomes,
    offerFunnel,
    mostActiveMonth,
  };
}
