import type { StatAccent } from "@/components/ui/stat-card";

export type InsightsTimeframe = "6m" | "12m" | "all";
export type InsightsMode = "pro" | "admin";
export type InsightsDataScope = "full_platform" | "limited_rls";
export type CompetitionLevel = "Low" | "Balanced" | "Competitive";
export type DemandTier = "High" | "Moderate" | "Emerging";

export interface InsightCategoryOption {
  id: number;
  name: string;
  color: string;
}

export interface MonthlyCategoryRecord {
  monthKey: string; // YYYY-MM
  year: number;
  month: number; // 1-12
  monthLabel: string; // e.g. "Nov '26"
  categoryId: number;
  /** Exact job counts in admin mode; unitless normalized share weights in pro mode. */
  totalJobs: number;
  openJobs: number;
  filledJobs: number;
  completedJobs: number;
  cancelledJobs: number;
  urgentJobs: number;
  /** Exact PKR in admin mode; unitless normalized share weights in pro mode. */
  completedRevenuePkr: number;
}

export interface CategorySupplyRecord {
  categoryId: number;
  /** Exact pro counts in admin mode; unitless share weights in pro mode. */
  approvedPros: number;
  availablePros: number;
  /** Percentage of all platform verified pros active in this category (0-100). */
  supplySharePct: number;
  avgStartingPrice: number | null;
}

export interface AreaMarketRecord {
  areaId: number;
  areaName: string;
  lat: number | null;
  lng: number | null;
  /** Exact counts in admin mode; 0 in pro mode (use demandSharePct / supplySharePct). */
  totalJobs: number;
  openJobs: number;
  completedJobs: number;
  jobsLast90d: number;
  completedRevenuePkr: number;
  approvedPros: number;
  availablePros: number;
  demandSharePct: number;
  supplySharePct: number;
  demandTier: DemandTier;
  competitionLevel: CompetitionLevel;
  demandToSupplyRatio: number | null;
}

export interface CategoryComputedSummary {
  categoryId: number;
  categoryName: string;
  color: string;
  totalJobs: number;
  openJobs: number;
  filledJobs: number;
  completedJobs: number;
  cancelledJobs: number;
  urgentJobs: number;
  demandSharePct: number;
  supplySharePct: number;
  totalRevenuePkr: number;
  revenueSharePct: number;
  avgJobValuePkr: number;
  approvedPros: number;
  availablePros: number;
  avgStartingPrice: number | null;
  demandToSupplyRatio: number | null;
  /** Relative demand share divided by relative supply share (>1.2 = underserved / low competition). */
  opportunityRatio: number | null;
  competitionLevel: CompetitionLevel;
  earningsTier: "Top tier" | "High" | "Moderate";
  recentPeriodJobs: number;
  priorPeriodJobs: number;
  growthPct: number | null;
  trendDirection: "rising" | "steady" | "declining" | "insufficient";
  projectedNextMonthJobs: number | null;
}

export interface YearlyMarketSummary {
  year: number;
  totalJobs: number;
  completedJobs: number;
  revenuePkr: number;
  avgJobValuePkr: number;
  /** Normalized 0-100 index relative to peak year for privacy-safe pro charts. */
  demandIndex: number;
  revenueIndex: number;
}

export interface SeasonalMonthProfile {
  month: number; // 1-12
  monthLabel: string; // Jan..Dec
  avgJobs: number;
  totalJobs: number;
  avgRevenuePkr: number;
  sampleYears: number;
  relativeIndex: number; // 100 = average month
  topCategoryName: string | null;
}

export interface ActionableInsightCard {
  id: string;
  tag: string;
  title: string;
  summary: string;
  metricLabel: string;
  accent: StatAccent;
  actionLabel?: string;
  actionHref?: string;
}

export interface ProInsightsContext {
  myCategoryIds: number[];
  myCategoryNames: string[];
  myAreaIds: number[];
}

export interface AdminInsightsGrowthPoint {
  monthKey: string;
  monthLabel: string;
  newCustomers: number;
  newPros: number;
}

export interface AdminInsightsContext {
  totalUsers: number;
  totalCustomers: number;
  totalApprovedPros: number;
  pendingApplications: number;
  monthlyUserGrowth: AdminInsightsGrowthPoint[];
}

export interface HistoricalResearchContext {
  included: boolean;
  startYear: number;
  endYear: number;
  yearsSpan: number;
  liveJobCount: number;
  sources: string[];
}

export interface MarketplaceInsightsPayload {
  mode: InsightsMode;
  /** When true, exact platform totals/counts/PKR are omitted and all platform metrics are normalized shares/indices. */
  privacyRedacted: boolean;
  dataScope: InsightsDataScope;
  generatedAt: string;
  earliestJobAt: string | null;
  latestJobAt: string | null;
  distinctActiveMonths: number;
  /** Server-verified minimum-sample flags (computed from real counts prior to redaction). */
  eligibility: {
    hasDemandData: boolean;
    hasRevenueData: boolean;
    hasForecastHistory: boolean;
    hasSeasonalHistory: boolean;
  };
  categories: InsightCategoryOption[];
  monthlyCategory: MonthlyCategoryRecord[];
  categorySupply: CategorySupplyRecord[];
  areaDemand: AreaMarketRecord[];
  totals: {
    totalPostedJobs: number;
    totalCompletedJobs: number;
    totalOpenJobs: number;
    totalFilledJobs: number;
    totalRevenuePkr: number;
    totalApprovedPros: number;
    totalAvailablePros: number;
  };
  proContext?: ProInsightsContext;
  adminContext?: AdminInsightsContext;
  researchContext?: HistoricalResearchContext;
}
