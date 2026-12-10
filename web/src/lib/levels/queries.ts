import { cache } from "react";
import {
  getCachedProProfileRow,
  getServerSupabase,
} from "@/lib/auth/server-viewer";
import {
  calculateLevelFromXp,
  computeUncreditedChallengeXp,
  estimateXpFromHistory,
  getCompletedChallengeIds,
  type ProfessionalChallengeMetrics,
} from "@/lib/levels/xp";

export interface ProfessionalLevelOverviewData {
  xp: number;
  level: number;
  xpFromDb: boolean;
  metrics: ProfessionalChallengeMetrics;
  claimedChallengeIds: string[];
  dbClaimedChallengeIds: string[];
}

export const fetchProfessionalLevelOverview = cache(
  async (professionalId: string): Promise<ProfessionalLevelOverviewData> => {
    const supabase = await getServerSupabase();

    const [
      proProfileRow,
      completedJobsRes,
      reviewsRes,
      offersRes,
      loginDaysRes,
      claimsRes,
    ] = await Promise.all([
      getCachedProProfileRow(professionalId),
      supabase
        .from("jobs")
        .select("id", { count: "estimated", head: true })
        .eq("assigned_professional_id", professionalId)
        .eq("status", "Completed"),
      supabase
        .from("reviews")
        .select("rating")
        .eq("professional_id", professionalId)
        .limit(500),
      supabase
        .from("offers")
        .select("id", { count: "estimated", head: true })
        .eq("professional_id", professionalId),
      supabase
        .from("professional_login_days")
        .select("login_date", { count: "estimated", head: true })
        .eq("professional_id", professionalId),
      supabase
        .from("professional_challenge_claims")
        .select("challenge_key, xp_reward")
        .eq("professional_id", professionalId)
        .limit(100),
    ]);

    const completedJobs = completedJobsRes.count ?? 0;
    const ratings = (reviewsRes.data ?? []).map((r) => Number(r.rating ?? 0));
    const fiveStarReviews = ratings.filter((r) => r >= 5).length;
    const positiveReviews = ratings.filter((r) => r >= 4).length;
    const offersSent = offersRes.count ?? 0;
    const loginDays = !loginDaysRes.error ? Math.max(1, loginDaysRes.count ?? 0) : 1;

    const metrics: ProfessionalChallengeMetrics = {
      loginDays,
      completedJobs,
      fiveStarReviews,
      positiveReviews,
      offersSent,
    };

    const claimedRows = !claimsRes.error && Array.isArray(claimsRes.data) ? claimsRes.data : [];
    const dbClaimedChallengeIds = claimedRows.map((c) => String(c.challenge_key));
    const completedChallengeIds = getCompletedChallengeIds(metrics);
    const claimedChallengeIds = Array.from(
      new Set([...dbClaimedChallengeIds, ...completedChallengeIds])
    );

    const xpFromDb = Boolean(proProfileRow);
    const xp = xpFromDb
      ? Math.max(0, Number(proProfileRow?.xp ?? 0)) +
        computeUncreditedChallengeXp(metrics, dbClaimedChallengeIds)
      : estimateXpFromHistory({
          completedJobsCount: completedJobs,
          reviewRatings: ratings,
          claimedChallengeXp: computeUncreditedChallengeXp(metrics, []),
        });
    const level = calculateLevelFromXp(xp);

    return {
      xp,
      level,
      xpFromDb,
      metrics,
      claimedChallengeIds,
      dbClaimedChallengeIds,
    };
  }
);
