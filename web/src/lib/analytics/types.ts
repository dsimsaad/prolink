export interface MonthlyEarningsPoint {
  monthKey: string;
  monthLabel: string;
  fullLabel: string;
  earningsPkr: number;
  completedJobs: number;
  offersSent: number;
  cancelledJobs: number;
}

export interface OfferFunnelStage {
  stage: "Offers Sent" | "Hired" | "Completed";
  count: number;
  conversionPct: number;
  fill: string;
}

export interface ProCategoryBreakdownItem {
  categoryId: number;
  categoryName: string;
  completedJobs: number;
  sharePct: number;
  earningsPkr: number;
  avgEarningsPkr: number;
  color: string;
}

export interface ProJobOutcomeSlice {
  status: "Completed" | "Active" | "Cancelled" | "Disputed";
  count: number;
  pct: number;
  color: string;
}

export interface ProAnalyticsData {
  totalEarningsPkr: number;
  pendingEarningsPkr: number;
  avgEarningsPerJobPkr: number;
  offersSent: number;
  offersAccepted: number;
  offerWinRatePct: number;
  completedJobs: number;
  activeJobs: number;
  cancelledJobs: number;
  disputedJobs: number;
  completionRatePct: number;
  cancellationRatePct: number;
  averageRating: number | null;
  reviewCount: number;
  monthlyTrend: MonthlyEarningsPoint[]; // 12 months chronological
  serviceDistribution: ProCategoryBreakdownItem[];
  jobOutcomes: ProJobOutcomeSlice[];
  offerFunnel: OfferFunnelStage[];
  mostActiveMonth: {
    fullLabel: string;
    completedJobs: number;
    offersSent: number;
    earningsPkr: number;
  } | null;
}

export type AdminAnalyticsRange = "7d" | "30d" | "all";

export interface PlatformGrowthPoint {
  key: string;
  label: string;
  newJobs: number;
  newUsers: number;
  newCustomers: number;
  newPros: number;
}

export interface AdminMonthlyGrowthPoint {
  monthKey: string;
  monthLabel: string;
  fullLabel: string;
  newCustomers: number;
  newPros: number;
  newJobs: number;
  completedJobs: number;
  gmvPkr: number;
}

export interface CategorySupplyDemandPoint {
  categoryId: number;
  categoryName: string;
  openJobs: number;
  totalJobs: number;
  completedJobs: number;
  verifiedPros: number;
  gmvPkr: number;
}

export interface JobStatusSlice {
  status: "Open" | "In Progress" | "Completed" | "Cancelled";
  count: number;
  color: string;
}

export interface AdminAnalyticsData {
  range: AdminAnalyticsRange;
  totalGmvPkr: number;
  avgJobValuePkr: number;
  completedJobsCount: number;
  jobFillRatePct: number;
  completionRatePct: number;
  filledJobsCount: number;
  postedJobsCount: number;
  verifiedProsCount: number;
  activeCustomersCount: number;
  newUsersInRange: number;
  newCustomersInRange: number;
  newProsInRange: number;
  activeQuotingProsCount: number;
  avgOffersPerJob: number;
  pendingVerificationsCount: number;
  disputedJobsCount: number;
  openReportsCount: number;
  pendingActionsCount: number;
  growthTrendGranularity: "daily" | "weekly";
  growthTrend: PlatformGrowthPoint[];
  monthlyGrowth: AdminMonthlyGrowthPoint[];
  supplyVsDemand: CategorySupplyDemandPoint[];
  jobStatusBreakdown: JobStatusSlice[];
  totalJobsInBreakdown: number;
}
