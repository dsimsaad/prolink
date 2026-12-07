export type XpEventType =
  | "job_completed"
  | "review_good"
  | "review_bad"
  | "challenge_completed";

export interface ProfessionalXpEvent {
  id: string;
  professional_id: string;
  event_type: XpEventType;
  xp_delta: number;
  xp_after: number;
  level_before: number;
  level_after: number;
  job_id: string | null;
  review_id: string | null;
  rating: number | null;
  job_title: string | null;
  seen_at: string | null;
  created_at: string;
}

export interface LevelTier {
  key: "newcomer" | "rising" | "skilled" | "trusted" | "expert" | "master";
  labelEn: string;
  labelUr: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  starFill: string;
  barGradient: string;
}

export interface ProfessionalLevelInfo {
  xp: number;
  level: number;
  currentLevelMinXp: number;
  nextLevelXp: number;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
  tier: LevelTier;
}

/**
 * XP Awards & Deductions
 * - Every completed job: +50 XP
 * - 5-star review: +35 XP
 * - 4-star review: +20 XP
 * - 3-star review: 0 XP (neutral)
 * - 2-star review: -15 XP
 * - 1-star review: -25 XP
 */
export const XP_REWARDS = {
  JOB_COMPLETED: 50,
  REVIEW_5_STAR: 35,
  REVIEW_4_STAR: 20,
  REVIEW_3_STAR: 0,
  REVIEW_2_STAR: -15,
  REVIEW_1_STAR: -25,
} as const;

export function getXpDeltaForReview(rating: number): number {
  const rounded = Math.round(rating);
  if (rounded >= 5) return XP_REWARDS.REVIEW_5_STAR;
  if (rounded === 4) return XP_REWARDS.REVIEW_4_STAR;
  if (rounded === 3) return XP_REWARDS.REVIEW_3_STAR;
  if (rounded === 2) return XP_REWARDS.REVIEW_2_STAR;
  if (rounded === 1) return XP_REWARDS.REVIEW_1_STAR;
  return 0;
}

export function getReviewXpEventType(rating: number): XpEventType | null {
  const delta = getXpDeltaForReview(rating);
  if (delta > 0) return "review_good";
  if (delta < 0) return "review_bad";
  return null;
}

/**
 * Minimum cumulative XP required to reach level L (L >= 1).
 * Level 1: 0, Level 2: 100, Level 3: 250, Level 4: 450, Level 5: 700...
 * Step between level L and L+1 is (50 + 50 * L).
 */
export function xpRequiredForLevel(level: number): number {
  const safeLevel = Math.max(1, Math.floor(level));
  return 25 * (safeLevel - 1) * (safeLevel + 2);
}

/**
 * Compute level (>= 1) from total XP (>= 0).
 */
export function calculateLevelFromXp(xp: number): number {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let level = 1;
  while (safeXp >= xpRequiredForLevel(level + 1)) {
    level += 1;
    if (level >= 99) break;
  }
  return level;
}

export function getLevelTier(level: number): LevelTier {
  if (level >= 15) {
    return {
      key: "master",
      labelEn: "Master Pro",
      labelUr: "ماسٹر ماہر",
      badgeBg: "bg-[var(--accent-soft)]",
      badgeText: "text-[var(--accent-badge-fg)]",
      badgeBorder: "border-[var(--accent-border)]",
      starFill: "var(--accent)",
      barGradient: "bg-[var(--accent)]",
    };
  }
  if (level >= 11) {
    return {
      key: "expert",
      labelEn: "Expert Pro",
      labelUr: "ماہرِ اعلیٰ",
      badgeBg: "bg-[var(--tile-coral-bg)]",
      badgeText: "text-[var(--tile-coral-fg)]",
      badgeBorder: "border-[var(--secondary-border)]",
      starFill: "var(--secondary)",
      barGradient: "bg-[var(--secondary)]",
    };
  }
  if (level >= 8) {
    return {
      key: "trusted",
      labelEn: "Trusted Pro",
      labelUr: "قابلِ اعتماد ماہر",
      badgeBg: "bg-[var(--tile-saffron-bg)]",
      badgeText: "text-[var(--tile-saffron-fg)]",
      badgeBorder: "border-[var(--accent-border)]",
      starFill: "var(--accent-dash)",
      barGradient: "bg-[var(--accent-dash)]",
    };
  }
  if (level >= 5) {
    return {
      key: "skilled",
      labelEn: "Skilled Pro",
      labelUr: "ہنرمند ماہر",
      badgeBg: "bg-[var(--tile-sage-bg)]",
      badgeText: "text-[var(--tile-sage-fg)]",
      badgeBorder: "border-[var(--success-border)]",
      starFill: "var(--success)",
      barGradient: "bg-[var(--success)]",
    };
  }
  if (level >= 3) {
    return {
      key: "rising",
      labelEn: "Rising Pro",
      labelUr: "ابھرتا ہوا ماہر",
      badgeBg: "bg-[var(--tile-sky-bg)]",
      badgeText: "text-[var(--tile-sky-fg)]",
      badgeBorder: "border-[var(--brand-soft-border)]",
      starFill: "var(--brand-highlight)",
      barGradient: "bg-[var(--brand-highlight)]",
    };
  }
  return {
    key: "newcomer",
    labelEn: "Newcomer",
    labelUr: "نیا ماہر",
    badgeBg: "bg-[var(--brand-soft)]",
    badgeText: "text-[var(--brand)]",
    badgeBorder: "border-[var(--brand-soft-border)]",
    starFill: "var(--brand)",
    barGradient: "bg-[var(--brand)]",
  };
}

export function getProfessionalLevelInfo(xp: number): ProfessionalLevelInfo {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const level = calculateLevelFromXp(safeXp);
  const currentLevelMinXp = xpRequiredForLevel(level);
  const nextLevelXp = xpRequiredForLevel(level + 1);
  const span = Math.max(1, nextLevelXp - currentLevelMinXp);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelMinXp);
  const xpNeededForNext = Math.max(0, nextLevelXp - safeXp);
  const progressPercent = Math.min(100, Math.round((xpIntoLevel / span) * 100));

  return {
    xp: safeXp,
    level,
    currentLevelMinXp,
    nextLevelXp,
    xpIntoLevel,
    xpNeededForNext,
    progressPercent,
    tier: getLevelTier(level),
  };
}

/**
 * Deterministic fallback calculation when DB xp columns are not yet migrated.
 */
export function estimateXpFromHistory(args: {
  completedJobsCount: number;
  reviewRatings?: number[];
  claimedChallengeXp?: number;
}): number {
  let total = Math.max(0, args.completedJobsCount) * XP_REWARDS.JOB_COMPLETED;
  if (args.reviewRatings) {
    for (const r of args.reviewRatings) {
      total = Math.max(0, total + getXpDeltaForReview(r));
    }
  }
  if (args.claimedChallengeXp && args.claimedChallengeXp > 0) {
    total += args.claimedChallengeXp;
  }
  return Math.max(0, total);
}

export interface LevelRankMilestone {
  minLevel: number;
  tier: LevelTier;
  descEn: string;
  descUr: string;
}

export const LEVEL_RANK_MILESTONES: LevelRankMilestone[] = [
  {
    minLevel: 1,
    tier: getLevelTier(1),
    descEn: "Approved professional starting on ProLink",
    descUr: "ProLink پر نئے منظور شدہ ماہر",
  },
  {
    minLevel: 3,
    tier: getLevelTier(3),
    descEn: "Building momentum with completed work",
    descUr: "مکمل کاموں کے ساتھ آگے بڑھتے ہوئے",
  },
  {
    minLevel: 5,
    tier: getLevelTier(5),
    descEn: "Proven specialist trusted by customers",
    descUr: "صارفین کے قابلِ اعتماد ہنرمند ماہر",
  },
  {
    minLevel: 8,
    tier: getLevelTier(8),
    descEn: "Consistent high-rated Lahore professional",
    descUr: "لاہور کے مستقل اعلیٰ ریٹنگ والے ماہر",
  },
  {
    minLevel: 11,
    tier: getLevelTier(11),
    descEn: "Top-tier craft and dependable service",
    descUr: "اعلیٰ معیار کی مہارت اور قابلِ بھروسہ سروس",
  },
  {
    minLevel: 15,
    tier: getLevelTier(15),
    descEn: "Elite ProLink master tradesperson",
    descUr: "ProLink کے ممتاز ماسٹر ماہر",
  },
];

export type ChallengeCategory = "logins" | "jobs" | "reviews" | "offers";

export interface ProfessionalChallengeMetrics {
  loginDays: number;
  completedJobs: number;
  fiveStarReviews: number;
  positiveReviews: number;
  offersSent: number;
}

export interface ChallengeDefinition {
  id: string;
  category: ChallengeCategory;
  titleEn: string;
  titleUr: string;
  descEn: string;
  descUr: string;
  target: number;
  xpReward: number;
  unitEn: string;
  unitUr: string;
  metricKey: keyof ProfessionalChallengeMetrics;
}

export const PROFESSIONAL_CHALLENGES: ChallengeDefinition[] = [
  {
    id: "login_3_days",
    category: "logins",
    titleEn: "3-Day Active Pro",
    titleUr: "3 دن مستقل لاگ ان",
    descEn: "Sign in to your Pro workspace on 3 different days",
    descUr: "3 مختلف دنوں میں اپنے پروفیشنل ورک اسپیس میں لاگ ان ہوں",
    target: 3,
    xpReward: 25,
    unitEn: "days",
    unitUr: "دن",
    metricKey: "loginDays",
  },
  {
    id: "login_7_days",
    category: "logins",
    titleEn: "7-Day Consistent Pro",
    titleUr: "7 دن مستقل لاگ ان",
    descEn: "Stay active and sign in across 7 different days",
    descUr: "7 مختلف دنوں میں فعال رہیں اور لاگ ان ہوں",
    target: 7,
    xpReward: 60,
    unitEn: "days",
    unitUr: "دن",
    metricKey: "loginDays",
  },
  {
    id: "login_14_days",
    category: "logins",
    titleEn: "14-Day Dedicated Pro",
    titleUr: "14 دن سرگرم ماہر",
    descEn: "Keep checking in across 14 different days",
    descUr: "14 مختلف دنوں میں پلیٹ فارم پر سرگرم رہیں",
    target: 14,
    xpReward: 120,
    unitEn: "days",
    unitUr: "دن",
    metricKey: "loginDays",
  },
  {
    id: "jobs_1",
    category: "jobs",
    titleEn: "First Job Done",
    titleUr: "پہلا کام مکمل",
    descEn: "Complete your first confirmed job on ProLink",
    descUr: "ProLink پر اپنا پہلا تصدیق شدہ کام مکمل کریں",
    target: 1,
    xpReward: 30,
    unitEn: "job",
    unitUr: "کام",
    metricKey: "completedJobs",
  },
  {
    id: "jobs_5",
    category: "jobs",
    titleEn: "5 Jobs Milestone",
    titleUr: "5 مکمل کام",
    descEn: "Complete 5 customer jobs successfully",
    descUr: "صارفین کے 5 کام کامیابی سے مکمل کریں",
    target: 5,
    xpReward: 75,
    unitEn: "jobs",
    unitUr: "کام",
    metricKey: "completedJobs",
  },
  {
    id: "jobs_15",
    category: "jobs",
    titleEn: "15 Jobs Specialist",
    titleUr: "15 مکمل کام",
    descEn: "Complete 15 jobs across your Lahore service areas",
    descUr: "اپنے سروس علاقوں میں 15 کام مکمل کریں",
    target: 15,
    xpReward: 150,
    unitEn: "jobs",
    unitUr: "کام",
    metricKey: "completedJobs",
  },
  {
    id: "jobs_30",
    category: "jobs",
    titleEn: "30 Jobs Veteran",
    titleUr: "30 مکمل کام",
    descEn: "Reach 30 confirmed completed jobs",
    descUr: "30 تصدیق شدہ مکمل کاموں کا سنگِ میل حاصل کریں",
    target: 30,
    xpReward: 300,
    unitEn: "jobs",
    unitUr: "کام",
    metricKey: "completedJobs",
  },
  {
    id: "review_five_star_1",
    category: "reviews",
    titleEn: "First 5-Star Review",
    titleUr: "پہلا 5 اسٹار ریویو",
    descEn: "Earn your first 5-star customer rating",
    descUr: "صارف کی جانب سے اپنا پہلا 5 اسٹار ریویو حاصل کریں",
    target: 1,
    xpReward: 40,
    unitEn: "review",
    unitUr: "ریویو",
    metricKey: "fiveStarReviews",
  },
  {
    id: "reviews_positive_5",
    category: "reviews",
    titleEn: "Customer Favourite",
    titleUr: "صارفین کی پسند",
    descEn: "Earn 5 reviews rated 4 stars or higher",
    descUr: "4 اسٹار یا اس سے زیادہ کے 5 ریویوز حاصل کریں",
    target: 5,
    xpReward: 100,
    unitEn: "reviews",
    unitUr: "ریویوز",
    metricKey: "positiveReviews",
  },
  {
    id: "offers_10",
    category: "offers",
    titleEn: "Active Quoter",
    titleUr: "متحرک پیشکش کنندہ",
    descEn: "Send 10 itemised quotes to local customers",
    descUr: "مقامی صارفین کو 10 تفصیلی پیشکشیں بھیجیں",
    target: 10,
    xpReward: 35,
    unitEn: "offers",
    unitUr: "پیشکشیں",
    metricKey: "offersSent",
  },
];

export interface ProfessionalChallengeProgress extends ChallengeDefinition {
  current: number;
  progressPercent: number;
  isCompleted: boolean;
  isClaimed: boolean;
  canClaim: boolean;
}

export function getCompletedChallengeIds(
  metrics: ProfessionalChallengeMetrics
): string[] {
  return PROFESSIONAL_CHALLENGES.filter(
    (def) => Math.max(0, metrics[def.metricKey] ?? 0) >= def.target
  ).map((def) => def.id);
}

export function computeUncreditedChallengeXp(
  metrics: ProfessionalChallengeMetrics,
  dbClaimedIds: Iterable<string>
): number {
  const claimedSet = new Set(dbClaimedIds);
  return PROFESSIONAL_CHALLENGES.reduce((sum, def) => {
    const rawCurrent = Math.max(0, metrics[def.metricKey] ?? 0);
    if (rawCurrent >= def.target && !claimedSet.has(def.id)) {
      return sum + def.xpReward;
    }
    return sum;
  }, 0);
}

export function buildProfessionalChallenges(
  metrics: ProfessionalChallengeMetrics,
  claimedIds: Set<string>
): ProfessionalChallengeProgress[] {
  return PROFESSIONAL_CHALLENGES.map((def) => {
    const rawCurrent = Math.max(0, metrics[def.metricKey] ?? 0);
    const current = Math.min(rawCurrent, def.target);
    const progressPercent = Math.min(
      100,
      Math.round((current / Math.max(1, def.target)) * 100)
    );
    const isCompleted = rawCurrent >= def.target;
    const isClaimed = isCompleted || claimedIds.has(def.id);
    return {
      ...def,
      current,
      progressPercent,
      isCompleted,
      isClaimed,
      canClaim: false,
    };
  });
}

