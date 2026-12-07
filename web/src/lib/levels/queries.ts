import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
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

export async function fetchProfessionalLevelOverview(
  professionalId: string
): Promise<ProfessionalLevelOverviewData> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const [
    proXpRes,
    completedJobsRes,
    reviewsRes,
    offersRes,
    loginDaysRes,
    claimsRes,
  ] = await Promise.all([
    supabase
      .from("professional_profiles")
      .select("xp, level")
      .eq("profile_id", professionalId)
      .maybeSingle(),
    supabase
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("assigned_professional_id", professionalId)
      .eq("status", "Completed"),
    supabase
      .from("reviews")
      .select("rating")
      .eq("professional_id", professionalId),
    supabase
      .from("offers")
      .select("id", { count: "exact", head: true })
      .eq("professional_id", professionalId),
    supabase
      .from("professional_login_days")
      .select("login_date", { count: "exact", head: true })
      .eq("professional_id", professionalId),
    supabase
      .from("professional_challenge_claims")
      .select("challenge_key, xp_reward")
      .eq("professional_id", professionalId),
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

  const xpFromDb = !proXpRes.error && Boolean(proXpRes.data);
  const xp = xpFromDb
    ? Math.max(0, Number(proXpRes.data?.xp ?? 0)) +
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
