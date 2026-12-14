export interface MonthlyEarningsPoint {
  monthKey: string;
  monthLabel: string;
  fullLabel: string;
  earningsPkr: number; // Gross completed job revenue (100%)
  platformFeePkr: number; // 10% ProLink platform commission
  netProfitPkr: number; // 90% Professional net profit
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
  earningsPkr: number; // Gross revenue (100%)
  platformFeePkr: number; // 10% platform fee
  netProfitPkr: number; // 90% professional net profit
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
  commissionRatePct: number;
  totalEarningsPkr: number; // Gross revenue (100%)
  totalRevenuePkr: number; // Alias for gross revenue (100%)
  platformFeePkr: number; // 10% platform commission
  netProfitPkr: number; // 90% professional net profit
  pendingEarningsPkr: number; // Pending gross revenue
  pendingPlatformFeePkr: number; // Pending 10% fee
  pendingNetProfitPkr: number; // Pending 90% net profit
  avgEarningsPerJobPkr: number; // Average gross revenue per job
  avgNetProfitPerJobPkr: number; // Average net profit per job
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

export type OverviewPeriod = "monthly" | "yearly" | "lifetime";

export type AdminAnalyticsRange = "7d" | "30d" | "all" | OverviewPeriod;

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
  gmvPkr: number; // Gross revenue (100%)
  platformProfitPkr: number; // 10% ProLink platform profit
  proPayoutPkr: number; // 90% professional profit share
}

export interface CategorySupplyDemandPoint {
  categoryId: number;
  categoryName: string;
  openJobs: number;
  totalJobs: number;
  completedJobs: number;
  verifiedPros: number;
  gmvPkr: number;
  platformProfitPkr: number;
  proPayoutPkr: number;
}

export interface JobStatusSlice {
  status: "Open" | "In Progress" | "Completed" | "Cancelled";
  count: number;
  color: string;
}

export interface AdminAnalyticsData {
  range: AdminAnalyticsRange;
  commissionRatePct: number;
  totalGmvPkr: number;
  platformProfitPkr: number; // 10% website profit from completed jobs
  proPayoutPkr: number; // 90% professional share
  avgJobValuePkr: number;
  avgPlatformProfitPerJobPkr: number;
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
