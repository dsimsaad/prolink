import type {
  ActionableInsightCard,
  CategoryComputedSummary,
  CompetitionLevel,
  InsightsTimeframe,
  MarketplaceInsightsPayload,
  MonthlyCategoryRecord,
  SeasonalMonthProfile,
  YearlyMarketSummary,
} from "@/lib/insights/types";
import { formatNumberPk, formatPkrExact } from "@/lib/analytics/format";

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

export interface MonthlyAggregatePoint {
  monthKey: string;
  monthLabel: string;
  year: number;
  month: number;
  totalJobs: number;
  openJobs: number;
  completedJobs: number;
  cancelledJobs: number;
  revenuePkr: number;
  /** 0-100 normalized index relative to peak month in the current window (for privacy-safe pro views). */
  demandIndex: number;
  completedIndex: number;
  revenueIndex: number;
}

export interface ComputedInsightsViewModel {
  filteredTotalJobs: number;
  filteredCompletedJobs: number;
  filteredOpenJobs: number;
  filteredFilledJobs: number;
  filteredRevenuePkr: number;
  filteredAvgJobValuePkr: number;
  filteredFillRatePct: number;
  monthlySeries: MonthlyAggregatePoint[];
  categorySummaries: CategoryComputedSummary[];
  topDemandCategories: CategoryComputedSummary[];
  topRevenueCategories: CategoryComputedSummary[];
  underservedCategories: CategoryComputedSummary[];
  trendingCategories: CategoryComputedSummary[];
  forecastCategories: CategoryComputedSummary[];
  yearlySummaries: YearlyMarketSummary[];
  seasonalProfile: SeasonalMonthProfile[];
  hasSufficientForecastHistory: boolean;
  hasSufficientSeasonalHistory: boolean;
  hasMultiYearHistory: boolean;
  recommendations: ActionableInsightCard[];
}

function getCutoffMonthKey(timeframe: InsightsTimeframe): string | null {
  if (timeframe === "all") return null;
  const now = new Date();
  const karachiNow = new Date(now.getTime() + 5 * 60 * 60 * 1000);
  const curYear = karachiNow.getUTCFullYear();
  const curMonth = karachiNow.getUTCMonth(); // 0-indexed
  const back = timeframe === "6m" ? 5 : 11;
  const totalMonths = curYear * 12 + curMonth - back;
  const y = Math.floor(totalMonths / 12);
  const m = ((totalMonths % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, "0")}`;
}

function linearForecastNextPoint(values: number[]): number | null {
  const n = values.length;
  if (n < 3) return null;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += i;
    sumY += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return Number((sumY / n).toFixed(2));
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const rawNext = intercept + slope * n;

  const recentAvg =
    values.slice(-3).reduce((acc, v) => acc + v, 0) / Math.min(3, n);
  const blended = 0.65 * rawNext + 0.35 * recentAvg;
  return Math.max(0, Number(blended.toFixed(2)));
}

function buildSortedMonthKeys(records: MonthlyCategoryRecord[]): string[] {
  return Array.from(new Set(records.map((r) => r.monthKey))).sort((a, b) =>
    a.localeCompare(b)
  );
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

function classifyEarningsTier(
  revenueSharePct: number,
  maxSharePct: number
): "Top tier" | "High" | "Moderate" {
  if (maxSharePct <= 0 || revenueSharePct <= 0) return "Moderate";
  const rel = revenueSharePct / maxSharePct;
  if (rel >= 0.7) return "Top tier";
  if (rel >= 0.35) return "High";
  return "Moderate";
}

export function computeInsightsViewModel(
  payload: MarketplaceInsightsPayload,
  timeframe: InsightsTimeframe,
  selectedCategoryId: number | "all"
): ComputedInsightsViewModel {
  const isRedacted = payload.privacyRedacted;
  const cutoffKey = getCutoffMonthKey(timeframe);

  const timeFilteredRecords = cutoffKey
    ? payload.monthlyCategory.filter((r) => r.monthKey >= cutoffKey)
    : payload.monthlyCategory;

  const seriesSourceRecords =
    selectedCategoryId === "all"
      ? timeFilteredRecords
      : timeFilteredRecords.filter((r) => r.categoryId === selectedCategoryId);

  // 1. Chronological monthly series (respects both timeframe and category filter)
  const monthlyMap = new Map<
    string,
    Omit<
      MonthlyAggregatePoint,
      "demandIndex" | "completedIndex" | "revenueIndex"
    >
  >();
  for (const row of seriesSourceRecords) {
    const cur = monthlyMap.get(row.monthKey) ?? {
      monthKey: row.monthKey,
      monthLabel: row.monthLabel,
      year: row.year,
      month: row.month,
      totalJobs: 0,
      openJobs: 0,
      completedJobs: 0,
      cancelledJobs: 0,
      revenuePkr: 0,
    };
    cur.totalJobs += row.totalJobs;
    cur.openJobs += row.openJobs;
    cur.completedJobs += row.completedJobs;
    cur.cancelledJobs += row.cancelledJobs;
    cur.revenuePkr += row.completedRevenuePkr;
    monthlyMap.set(row.monthKey, cur);
  }

  const rawMonthlySeries = Array.from(monthlyMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
  const maxMonthJobs = rawMonthlySeries.reduce(
    (m, p) => Math.max(m, p.totalJobs),
    0
  );
  const maxMonthRev = rawMonthlySeries.reduce(
    (m, p) => Math.max(m, p.revenuePkr),
    0
  );

  const monthlySeries: MonthlyAggregatePoint[] = rawMonthlySeries.map((pt) => ({
    ...pt,
    demandIndex:
      maxMonthJobs > 0 ? Math.round((pt.totalJobs / maxMonthJobs) * 100) : 0,
    completedIndex:
      maxMonthJobs > 0
        ? Math.round((pt.completedJobs / maxMonthJobs) * 100)
        : 0,
    revenueIndex:
      maxMonthRev > 0 ? Math.round((pt.revenuePkr / maxMonthRev) * 100) : 0,
  }));

  // Totals for active filter selection
  let filteredTotalJobs = 0;
  let filteredCompletedJobs = 0;
  let filteredOpenJobs = 0;
  let filteredFilledJobs = 0;
  let filteredRevenuePkr = 0;

  for (const row of seriesSourceRecords) {
    filteredTotalJobs += row.totalJobs;
    filteredCompletedJobs += row.completedJobs;
    filteredOpenJobs += row.openJobs;
    filteredFilledJobs += row.filledJobs;
    filteredRevenuePkr += row.completedRevenuePkr;
  }

  const filteredAvgJobValuePkr =
    !isRedacted && filteredCompletedJobs > 0
      ? Math.round(filteredRevenuePkr / filteredCompletedJobs)
      : 0;
  const filteredFillRatePct =
    filteredTotalJobs > 0
      ? Math.round((filteredFilledJobs / filteredTotalJobs) * 100)
      : 0;

  // 2. Category summaries
  const supplyByCat = new Map(
    payload.categorySupply.map((s) => [s.categoryId, s])
  );

  let allCatsTotalJobsInRange = 0;
  let allCatsRevenueInRange = 0;
  for (const r of timeFilteredRecords) {
    allCatsTotalJobsInRange += r.totalJobs;
    allCatsRevenueInRange += r.completedRevenuePkr;
  }

  const allMonthKeys = buildSortedMonthKeys(payload.monthlyCategory);
  const recentForecastMonths = allMonthKeys.slice(-12);
  const hasSufficientForecastHistory =
    payload.eligibility.hasForecastHistory && recentForecastMonths.length >= 3;

  const splitIdx = Math.floor(recentForecastMonths.length / 2);
  const priorMonthSet = new Set(recentForecastMonths.slice(0, splitIdx));
  const recentMonthSet = new Set(recentForecastMonths.slice(splitIdx));

  const jobsByCatAndMonth = new Map<number, Map<string, number>>();
  for (const r of payload.monthlyCategory) {
    const inner =
      jobsByCatAndMonth.get(r.categoryId) ?? new Map<string, number>();
    inner.set(r.monthKey, (inner.get(r.monthKey) ?? 0) + r.totalJobs);
    jobsByCatAndMonth.set(r.categoryId, inner);
  }

  const aggByCat = new Map<
    number,
    {
      totalJobs: number;
      openJobs: number;
      filledJobs: number;
      completedJobs: number;
      cancelledJobs: number;
      urgentJobs: number;
      totalRevenuePkr: number;
    }
  >();

  for (const r of timeFilteredRecords) {
    const cur = aggByCat.get(r.categoryId) ?? {
      totalJobs: 0,
      openJobs: 0,
      filledJobs: 0,
      completedJobs: 0,
      cancelledJobs: 0,
      urgentJobs: 0,
      totalRevenuePkr: 0,
    };
    cur.totalJobs += r.totalJobs;
    cur.openJobs += r.openJobs;
    cur.filledJobs += r.filledJobs;
    cur.completedJobs += r.completedJobs;
    cur.cancelledJobs += r.cancelledJobs;
    cur.urgentJobs += r.urgentJobs;
    cur.totalRevenuePkr += r.completedRevenuePkr;
    aggByCat.set(r.categoryId, cur);
  }

  const rawRevShares = payload.categories.map((cat) => {
    const rev = aggByCat.get(cat.id)?.totalRevenuePkr ?? 0;
    return allCatsRevenueInRange > 0 ? (rev / allCatsRevenueInRange) * 100 : 0;
  });
  const maxRevSharePct =
    rawRevShares.length > 0 ? Math.max(...rawRevShares) : 0;

  const categorySummaries: CategoryComputedSummary[] = payload.categories.map(
    (cat, idx) => {
      const agg = aggByCat.get(cat.id) ?? {
        totalJobs: 0,
        openJobs: 0,
        filledJobs: 0,
        completedJobs: 0,
        cancelledJobs: 0,
        urgentJobs: 0,
        totalRevenuePkr: 0,
      };
      const supply = supplyByCat.get(cat.id);
      const approvedPros = supply?.approvedPros ?? 0;
      const availablePros = supply?.availablePros ?? 0;
      const supplySharePct = supply?.supplySharePct ?? 0;

      const demandSharePct =
        allCatsTotalJobsInRange > 0
          ? Number(
              ((agg.totalJobs / allCatsTotalJobsInRange) * 100).toFixed(1)
            )
          : 0;
      const revenueSharePct = Number((rawRevShares[idx] ?? 0).toFixed(1));
      const avgJobValuePkr =
        !isRedacted && agg.completedJobs > 0
          ? Math.round(agg.totalRevenuePkr / agg.completedJobs)
          : 0;

      const demandToSupplyRatio = isRedacted
        ? null
        : agg.totalJobs === 0 && approvedPros === 0
          ? null
          : approvedPros === 0
            ? Number((agg.totalJobs * 2).toFixed(2))
            : Number((agg.totalJobs / approvedPros).toFixed(2));

      const opportunityRatio =
        demandSharePct === 0
          ? null
          : supplySharePct === 0
            ? Number((demandSharePct / 5).toFixed(2))
            : Number((demandSharePct / supplySharePct).toFixed(2));

      const competitionLevel = classifyCompetition(
        demandSharePct,
        supplySharePct
      );
      const earningsTier = classifyEarningsTier(
        revenueSharePct,
        maxRevSharePct
      );

      // Momentum calculation over full history
      const catMonthly =
        jobsByCatAndMonth.get(cat.id) ?? new Map<string, number>();
      let priorPeriodJobs = 0;
      let recentPeriodJobs = 0;

      if (recentForecastMonths.length >= 2) {
        for (const mk of priorMonthSet) {
          priorPeriodJobs += catMonthly.get(mk) ?? 0;
        }
        for (const mk of recentMonthSet) {
          recentPeriodJobs += catMonthly.get(mk) ?? 0;
        }
      }

      let growthPct: number | null = null;
      let trendDirection: CategoryComputedSummary["trendDirection"] =
        "insufficient";

      const hasEnoughCatActivity = isRedacted
        ? priorPeriodJobs + recentPeriodJobs > 0
        : priorPeriodJobs + recentPeriodJobs >= 2;

      if (recentForecastMonths.length >= 2 && hasEnoughCatActivity) {
        if (priorPeriodJobs === 0 && recentPeriodJobs > 0) {
          growthPct = 100;
          trendDirection = "rising";
        } else if (priorPeriodJobs > 0) {
          growthPct = Math.round(
            ((recentPeriodJobs - priorPeriodJobs) / priorPeriodJobs) * 100
          );
          if (growthPct >= 10) trendDirection = "rising";
          else if (growthPct <= -10) trendDirection = "declining";
          else trendDirection = "steady";
        }
      }

      let projectedNextMonthJobs: number | null = null;
      if (hasSufficientForecastHistory) {
        const seriesVals = recentForecastMonths.map(
          (mk) => catMonthly.get(mk) ?? 0
        );
        const totalInSeries = seriesVals.reduce((a, b) => a + b, 0);
        const minThreshold = isRedacted ? 0.0001 : 2;
        if (totalInSeries >= minThreshold) {
          projectedNextMonthJobs = linearForecastNextPoint(seriesVals);
        }
      }

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        color: cat.color,
        totalJobs: agg.totalJobs,
        openJobs: agg.openJobs,
        filledJobs: agg.filledJobs,
        completedJobs: agg.completedJobs,
        cancelledJobs: agg.cancelledJobs,
        urgentJobs: agg.urgentJobs,
        demandSharePct,
        supplySharePct,
        totalRevenuePkr: agg.totalRevenuePkr,
        revenueSharePct,
        avgJobValuePkr,
        approvedPros,
        availablePros,
        avgStartingPrice: supply?.avgStartingPrice ?? null,
        demandToSupplyRatio,
        opportunityRatio,
        competitionLevel,
        earningsTier,
        recentPeriodJobs,
        priorPeriodJobs,
        growthPct,
        trendDirection,
        projectedNextMonthJobs,
      };
    }
  );

  const topDemandCategories = [...categorySummaries]
    .filter((c) => c.totalJobs > 0)
    .sort(
      (a, b) =>
        b.demandSharePct - a.demandSharePct ||
        b.totalJobs - a.totalJobs ||
        b.revenueSharePct - a.revenueSharePct
    );

  const topRevenueCategories = [...categorySummaries]
    .filter((c) => c.totalRevenuePkr > 0)
    .sort(
      (a, b) =>
        b.revenueSharePct - a.revenueSharePct ||
        b.totalRevenuePkr - a.totalRevenuePkr
    );

  const underservedCategories = [...categorySummaries]
    .filter((c) => c.totalJobs > 0 || c.openJobs > 0)
    .sort((a, b) => {
      const ratioA = isRedacted
        ? (a.opportunityRatio ?? 0)
        : (a.demandToSupplyRatio ?? 0);
      const ratioB = isRedacted
        ? (b.opportunityRatio ?? 0)
        : (b.demandToSupplyRatio ?? 0);
      return ratioB - ratioA || b.demandSharePct - a.demandSharePct;
    });

  const trendingCategories = [...categorySummaries]
    .filter((c) => c.trendDirection === "rising" && c.growthPct !== null)
    .sort(
      (a, b) =>
        (b.growthPct ?? 0) - (a.growthPct ?? 0) ||
        b.demandSharePct - a.demandSharePct
    );

  const forecastCategories = [...categorySummaries]
    .filter((c) => c.projectedNextMonthJobs !== null)
    .sort(
      (a, b) =>
        (b.projectedNextMonthJobs ?? 0) - (a.projectedNextMonthJobs ?? 0)
    );

  // 3. Historical Yearly Breakdown
  const yearlyRecords =
    selectedCategoryId === "all"
      ? payload.monthlyCategory
      : payload.monthlyCategory.filter(
          (r) => r.categoryId === selectedCategoryId
        );

  const yearMap = new Map<
    number,
    { totalJobs: number; completedJobs: number; revenuePkr: number }
  >();
  for (const r of yearlyRecords) {
    const cur = yearMap.get(r.year) ?? {
      totalJobs: 0,
      completedJobs: 0,
      revenuePkr: 0,
    };
    cur.totalJobs += r.totalJobs;
    cur.completedJobs += r.completedJobs;
    cur.revenuePkr += r.completedRevenuePkr;
    yearMap.set(r.year, cur);
  }

  const rawYearRows = Array.from(yearMap.entries()).sort((a, b) => a[0] - b[0]);
  const maxYearJobs = rawYearRows.reduce(
    (m, [, s]) => Math.max(m, s.totalJobs),
    0
  );
  const maxYearRev = rawYearRows.reduce(
    (m, [, s]) => Math.max(m, s.revenuePkr),
    0
  );

  const yearlySummaries: YearlyMarketSummary[] = rawYearRows.map(
    ([year, stats]) => ({
      year,
      totalJobs: stats.totalJobs,
      completedJobs: stats.completedJobs,
      revenuePkr: stats.revenuePkr,
      avgJobValuePkr:
        !isRedacted && stats.completedJobs > 0
          ? Math.round(stats.revenuePkr / stats.completedJobs)
          : 0,
      demandIndex:
        maxYearJobs > 0
          ? Math.round((stats.totalJobs / maxYearJobs) * 100)
          : 0,
      revenueIndex:
        maxYearRev > 0 ? Math.round((stats.revenuePkr / maxYearRev) * 100) : 0,
    })
  );

  const hasMultiYearHistory = yearlySummaries.length >= 2;

  // 4. Seasonal Calendar-Month Profile
  const distinctCalendarMonths = new Set(yearlyRecords.map((r) => r.month));
  const hasSufficientSeasonalHistory =
    payload.eligibility.hasSeasonalHistory && distinctCalendarMonths.size >= 4;

  const catNameById = new Map(payload.categories.map((c) => [c.id, c.name]));
  const seasonalBuckets = new Map<
    number,
    {
      years: Set<number>;
      totalJobs: number;
      totalRevenuePkr: number;
      catTotals: Map<number, number>;
    }
  >();

  for (const r of yearlyRecords) {
    const cur = seasonalBuckets.get(r.month) ?? {
      years: new Set<number>(),
      totalJobs: 0,
      totalRevenuePkr: 0,
      catTotals: new Map<number, number>(),
    };
    cur.years.add(r.year);
    cur.totalJobs += r.totalJobs;
    cur.totalRevenuePkr += r.completedRevenuePkr;
    cur.catTotals.set(
      r.categoryId,
      (cur.catTotals.get(r.categoryId) ?? 0) + r.totalJobs
    );
    seasonalBuckets.set(r.month, cur);
  }

  const rawSeasonal: Omit<SeasonalMonthProfile, "relativeIndex">[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const entry = seasonalBuckets.get(m);
    const sampleYears = entry ? Math.max(1, entry.years.size) : 0;
    const totalJobs = entry?.totalJobs ?? 0;
    const avgJobs =
      sampleYears > 0 ? Number((totalJobs / sampleYears).toFixed(2)) : 0;
    const avgRevenuePkr =
      sampleYears > 0
        ? Math.round((entry?.totalRevenuePkr ?? 0) / sampleYears)
        : 0;

    let topCategoryName: string | null = null;
    if (entry && entry.catTotals.size > 0) {
      let bestId = -1;
      let bestCount = 0;
      for (const [cid, cnt] of entry.catTotals.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestId = cid;
        }
      }
      topCategoryName = catNameById.get(bestId) ?? null;
    }

    rawSeasonal.push({
      month: m,
      monthLabel: SHORT_MONTHS[m - 1] ?? "",
      avgJobs,
      totalJobs,
      avgRevenuePkr,
      sampleYears,
      topCategoryName,
    });
  }

  const activeSeasonalMonths = rawSeasonal.filter((s) => s.sampleYears > 0);
  const overallMonthlyAvg =
    activeSeasonalMonths.length > 0
      ? activeSeasonalMonths.reduce((sum, s) => sum + s.avgJobs, 0) /
        activeSeasonalMonths.length
      : 0;

  const seasonalProfile: SeasonalMonthProfile[] = rawSeasonal.map((item) => ({
    ...item,
    relativeIndex:
      overallMonthlyAvg > 0 && item.sampleYears > 0
        ? Math.round((item.avgJobs / overallMonthlyAvg) * 100)
        : 0,
  }));

  // 5. Actionable Recommendations (strictly relative/share-based for Pros; full numbers for Admins)
  const recommendations: ActionableInsightCard[] = [];
  const topDemand = topDemandCategories[0] ?? null;
  const topRevenue = topRevenueCategories[0] ?? null;
  const topUnderserved = underservedCategories[0] ?? null;
  const fastestGrowing = trendingCategories[0] ?? null;
  const topAreaDemand =
    [...payload.areaDemand]
      .filter((a) => a.demandSharePct > 0 || a.totalJobs > 0)
      .sort(
        (a, b) => b.demandSharePct - a.demandSharePct || b.totalJobs - a.totalJobs
      )[0] ?? null;
  const topAreaGap =
    [...payload.areaDemand]
      .filter((a) => a.demandSharePct > 0 || a.totalJobs > 0)
      .sort(
        (a, b) =>
          (b.demandToSupplyRatio ??
            (b.supplySharePct > 0
              ? b.demandSharePct / b.supplySharePct
              : b.demandSharePct)) -
            (a.demandToSupplyRatio ??
              (a.supplySharePct > 0
                ? a.demandSharePct / a.supplySharePct
                : a.demandSharePct)) || b.demandSharePct - a.demandSharePct
      )[0] ?? null;

  const peakSeasonMonth = hasSufficientSeasonalHistory
    ? [...seasonalProfile]
        .filter((s) => s.sampleYears > 0)
        .sort((a, b) => b.relativeIndex - a.relativeIndex)[0] ?? null
    : null;

  if (payload.mode === "pro") {
    const mySkillSet = new Set(payload.proContext?.myCategoryIds ?? []);
    const strongMatchingSkill = topDemandCategories.find((c) =>
      mySkillSet.has(c.categoryId)
    );
    const underservedOutsideSkills = underservedCategories.find(
      (c) => !mySkillSet.has(c.categoryId) && c.demandSharePct > 0
    );

    if (strongMatchingSkill) {
      recommendations.push({
        id: "pro-strong-demand",
        tag: "High demand",
        title: `Focus quoting on ${strongMatchingSkill.categoryName}`,
        summary: `${strongMatchingSkill.categoryName} accounts for ${strongMatchingSkill.demandSharePct}% of customer demand on ProLink and matches your registered skills. Responding quickly to new requests here gives you the strongest lead flow.`,
        metricLabel: `${strongMatchingSkill.demandSharePct}% demand share`,
        accent: "emerald",
        actionLabel: "Browse matching opportunities",
        actionHref: "/pro/opportunities",
      });
    } else if (topDemand) {
      recommendations.push({
        id: "pro-top-demand",
        tag: "Most requested",
        title: `${topDemand.categoryName} leads customer demand`,
        summary: `${topDemand.categoryName} currently captures ${topDemand.demandSharePct}% of marketplace requests — the highest share of any trade. If you are qualified in this category, adding it to your profile can broaden your opportunities.`,
        metricLabel: `${topDemand.demandSharePct}% demand share`,
        accent: "emerald",
        actionLabel: "Update profile skills",
        actionHref: "/pro/profile",
      });
    }

    if (underservedOutsideSkills) {
      recommendations.push({
        id: "pro-expand-trade",
        tag: "Growth opportunity",
        title: `Lower competition in ${underservedOutsideSkills.categoryName}`,
        summary: `Customer demand share in ${underservedOutsideSkills.categoryName} (${underservedOutsideSkills.demandSharePct}%) outpaces professional supply share (${underservedOutsideSkills.supplySharePct}%), signaling ${underservedOutsideSkills.competitionLevel.toLowerCase()} bidding competition for qualified pros.`,
        metricLabel: `${underservedOutsideSkills.competitionLevel} competition`,
        accent: "violet",
        actionLabel: "Manage skills",
        actionHref: "/pro/profile",
      });
    } else if (topUnderserved) {
      recommendations.push({
        id: "pro-underserved",
        tag: "Market gap",
        title: `Favorable demand-to-supply in ${topUnderserved.categoryName}`,
        summary: `${topUnderserved.categoryName} shows a strong balance of customer demand (${topUnderserved.demandSharePct}% share) relative to professional supply (${topUnderserved.supplySharePct}% share), creating stronger quote conversion potential.`,
        metricLabel: `${topUnderserved.competitionLevel} competition`,
        accent: "violet",
      });
    }

    if (topRevenue) {
      recommendations.push({
        id: "pro-top-revenue",
        tag: "Earnings share",
        title: `${topRevenue.categoryName} captures the largest revenue share`,
        summary: `Historically, ${topRevenue.categoryName} represents ${topRevenue.revenueSharePct}% of completed job value across the platform (${topRevenue.earningsTier.toLowerCase()} earning category). Prioritizing well-scoped quotes in high-share trades can improve monthly income.`,
        metricLabel: `${topRevenue.revenueSharePct}% revenue share`,
        accent: "teal",
      });
    }

    if (peakSeasonMonth) {
      recommendations.push({
        id: "pro-seasonal-prep",
        tag: "Seasonal timing",
        title: `Expect higher workloads around ${peakSeasonMonth.monthLabel}`,
        summary: `Historical platform trends show ${peakSeasonMonth.monthLabel} runs at ${peakSeasonMonth.relativeIndex}% of typical monthly demand${peakSeasonMonth.topCategoryName ? `, led by ${peakSeasonMonth.topCategoryName}` : ""}. Keep your availability set to Available ahead of peak months.`,
        metricLabel: `${peakSeasonMonth.relativeIndex}% seasonal index`,
        accent: "amber",
      });
    } else if (topAreaDemand) {
      recommendations.push({
        id: "pro-area-focus",
        tag: "Top area",
        title: `Highest customer demand in ${topAreaDemand.areaName}`,
        summary: `${topAreaDemand.areaName} accounts for ${topAreaDemand.demandSharePct}% of service requests (${topAreaDemand.demandTier.toLowerCase()} demand tier, ${topAreaDemand.competitionLevel.toLowerCase()} competition). Covering high-demand neighborhoods helps maintain steady bookings.`,
        metricLabel: `${topAreaDemand.demandSharePct}% area share`,
        accent: "sky",
        actionLabel: "Adjust service areas",
        actionHref: "/pro/profile",
      });
    }
  } else {
    // Admin mode recommendations: full exact platform numbers for operational decisions
    if (topUnderserved) {
      recommendations.push({
        id: "admin-supply-gap",
        tag: "Recruitment priority",
        title: `Recruit professionals in ${topUnderserved.categoryName}`,
        summary: `${topUnderserved.categoryName} has the tightest supply-demand balance with ${formatNumberPk(topUnderserved.totalJobs)} jobs (${topUnderserved.openJobs} currently open) versus ${topUnderserved.approvedPros} verified professionals (${topUnderserved.availablePros} available).`,
        metricLabel:
          topUnderserved.demandToSupplyRatio !== null
            ? `${topUnderserved.demandToSupplyRatio} jobs / pro`
            : `${topUnderserved.openJobs} open`,
        accent: "amber",
        actionLabel: "Review applications",
        actionHref: "/admin/applications",
      });
    }

    if (fastestGrowing) {
      recommendations.push({
        id: "admin-rising-category",
        tag: "Growth momentum",
        title: `${fastestGrowing.categoryName} demand is accelerating`,
        summary: `Requests rose +${fastestGrowing.growthPct}% in the recent period (${fastestGrowing.recentPeriodJobs} vs. ${fastestGrowing.priorPeriodJobs} previously). Monitor pro onboarding and response times to keep fill rates high.`,
        metricLabel: `+${fastestGrowing.growthPct}% momentum`,
        accent: "emerald",
        actionLabel: "Manage categories",
        actionHref: "/admin/categories",
      });
    } else if (topDemand) {
      recommendations.push({
        id: "admin-top-category",
        tag: "Core volume",
        title: `${topDemand.categoryName} drives ${topDemand.demandSharePct}% of volume`,
        summary: `${formatNumberPk(topDemand.totalJobs)} requests were posted in ${topDemand.categoryName}, making it the platform's primary acquisition and retention trade.`,
        metricLabel: `${topDemand.demandSharePct}% of jobs`,
        accent: "emerald",
      });
    }

    if (topRevenue) {
      recommendations.push({
        id: "admin-revenue-driver",
        tag: "Revenue driver",
        title: `${topRevenue.categoryName} generates the highest GMV`,
        summary: `Completed ${topRevenue.categoryName} jobs total ${formatPkrExact(topRevenue.totalRevenuePkr)} (${topRevenue.revenueSharePct}% of platform agreed value, avg ${formatPkrExact(topRevenue.avgJobValuePkr)} per job).`,
        metricLabel: `${topRevenue.revenueSharePct}% of GMV`,
        accent: "teal",
      });
    }

    if (topAreaGap) {
      recommendations.push({
        id: "admin-area-gap",
        tag: "Geographic coverage",
        title: `Expand supply coverage in ${topAreaGap.areaName}`,
        summary: `${topAreaGap.areaName} recorded ${formatNumberPk(topAreaGap.totalJobs)} jobs (${topAreaGap.jobsLast90d} in the last 90 days) served by ${topAreaGap.approvedPros} approved pros. Targeted local outreach can shorten customer wait times.`,
        metricLabel: `${topAreaGap.approvedPros} pros vs ${topAreaGap.totalJobs} jobs`,
        accent: "sky",
        actionLabel: "Inspect area analytics",
        actionHref: "/admin/analytics",
      });
    }
  }

  return {
    filteredTotalJobs,
    filteredCompletedJobs,
    filteredOpenJobs,
    filteredFilledJobs,
    filteredRevenuePkr,
    filteredAvgJobValuePkr,
    filteredFillRatePct,
    monthlySeries,
    categorySummaries,
    topDemandCategories,
    topRevenueCategories,
    underservedCategories,
    trendingCategories,
    forecastCategories,
    yearlySummaries,
    seasonalProfile,
    hasSufficientForecastHistory,
    hasSufficientSeasonalHistory,
    hasMultiYearHistory,
    recommendations,
  };
}
