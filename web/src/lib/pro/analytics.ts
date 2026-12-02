import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import type {
  MonthlyEarningsPoint,
  OfferFunnelStage,
  ProAnalyticsData,
} from "@/lib/analytics/types";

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

function buildLastSixMonthBuckets(now: Date): MonthlyEarningsPoint[] {
  const { year: curYear, month: curMonth } = getKarachiYearMonth(now);
  const buckets: MonthlyEarningsPoint[] = [];

  for (let offset = 5; offset >= 0; offset -= 1) {
    const totalMonths = curYear * 12 + curMonth - offset;
    const year = Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12;
    buckets.push({
      monthKey: formatMonthKey(year, month),
      monthLabel: SHORT_MONTHS[month] ?? "",
      earningsPkr: 0,
      completedJobs: 0,
    });
  }

  return buckets;
}

export async function fetchProfessionalAnalytics(
  professionalId: string
): Promise<ProAnalyticsData> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const [offersRes, jobsRes, reviewsRes] = await Promise.all([
    supabase
      .from("offers")
      .select("id, job_id, price, status, created_at")
      .eq("professional_id", professionalId),
    supabase
      .from("jobs")
      .select("id, status, professional_marked_done_at, updated_at, created_at")
      .eq("assigned_professional_id", professionalId),
    supabase
      .from("reviews")
      .select("rating")
      .eq("professional_id", professionalId),
  ]);

  const rawOffers = (offersRes.data ?? []) as {
    id: string;
    job_id: string;
    price: number | string;
    status: string;
    created_at: string;
  }[];

  const rawJobs = (jobsRes.data ?? []) as {
    id: string;
    status: string;
    professional_marked_done_at: string | null;
    updated_at: string;
    created_at: string;
  }[];

  const rawReviews = (reviewsRes.data ?? []) as {
    rating: number | string;
  }[];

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
  }

  const offerWinRatePct =
    offersSent > 0 ? Math.round((offersAccepted / offersSent) * 100) : 0;

  const monthlyTrend = buildLastSixMonthBuckets(new Date());
  const bucketByKey = new Map<string, MonthlyEarningsPoint>();
  for (const bucket of monthlyTrend) {
    bucketByKey.set(bucket.monthKey, bucket);
  }

  let totalEarningsPkr = 0;
  let pendingEarningsPkr = 0;
  let completedJobs = 0;
  let activeJobs = 0;

  for (const job of rawJobs) {
    if (job.status === "Assigned" || job.status === "In progress") {
      activeJobs += 1;
      pendingEarningsPkr += acceptedOfferPriceByJobId.get(String(job.id)) ?? 0;
      continue;
    }

    if (job.status === "Completed") {
      completedJobs += 1;
      const agreedPrice = acceptedOfferPriceByJobId.get(String(job.id)) ?? 0;
      totalEarningsPkr += agreedPrice;

      const completedIso =
        job.professional_marked_done_at ?? job.updated_at ?? job.created_at;
      const parsed = new Date(completedIso);
      if (!Number.isNaN(parsed.getTime())) {
        const { year, month } = getKarachiYearMonth(parsed);
        const bucket = bucketByKey.get(formatMonthKey(year, month));
        if (bucket) {
          bucket.completedJobs += 1;
          bucket.earningsPkr += agreedPrice;
        }
      }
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
      fill: "#0B5D3B",
    },
    {
      stage: "Hired",
      count: hiredCount,
      conversionPct:
        funnelBase > 0 ? Math.round((hiredCount / funnelBase) * 100) : 0,
      fill: "#F59E0B",
    },
    {
      stage: "Completed",
      count: completedJobs,
      conversionPct:
        funnelBase > 0 ? Math.round((completedJobs / funnelBase) * 100) : 0,
      fill: "#22C55E",
    },
  ];

  return {
    totalEarningsPkr,
    pendingEarningsPkr,
    offersSent,
    offersAccepted,
    offerWinRatePct,
    completedJobs,
    activeJobs,
    averageRating,
    reviewCount,
    monthlyTrend,
    offerFunnel,
  };
}
