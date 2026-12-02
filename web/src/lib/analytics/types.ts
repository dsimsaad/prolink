export interface MonthlyEarningsPoint {
  monthKey: string;
  monthLabel: string;
  earningsPkr: number;
  completedJobs: number;
}

export interface OfferFunnelStage {
  stage: "Offers Sent" | "Hired" | "Completed";
  count: number;
  conversionPct: number;
  fill: string;
}

export interface ProAnalyticsData {
  totalEarningsPkr: number;
  pendingEarningsPkr: number;
  offersSent: number;
  offersAccepted: number;
  offerWinRatePct: number;
  completedJobs: number;
  activeJobs: number;
  averageRating: number | null;
  reviewCount: number;
  monthlyTrend: MonthlyEarningsPoint[];
  offerFunnel: OfferFunnelStage[];
}

export type AdminAnalyticsRange = "7d" | "30d" | "all";

export interface PlatformGrowthPoint {
  key: string;
  label: string;
  newJobs: number;
  newUsers: number;
}

export interface CategorySupplyDemandPoint {
  categoryId: number;
  categoryName: string;
  openJobs: number;
  verifiedPros: number;
}

export interface JobStatusSlice {
  status: "Open" | "In Progress" | "Completed" | "Cancelled";
  count: number;
  color: string;
}

export interface AdminAnalyticsData {
  range: AdminAnalyticsRange;
  totalGmvPkr: number;
  completedJobsCount: number;
  jobFillRatePct: number;
  filledJobsCount: number;
  postedJobsCount: number;
  verifiedProsCount: number;
  activeCustomersCount: number;
  newUsersInRange: number;
  pendingVerificationsCount: number;
  disputedJobsCount: number;
  openReportsCount: number;
  pendingActionsCount: number;
  growthTrendGranularity: "daily" | "weekly";
  growthTrend: PlatformGrowthPoint[];
  supplyVsDemand: CategorySupplyDemandPoint[];
  jobStatusBreakdown: JobStatusSlice[];
  totalJobsInBreakdown: number;
}
