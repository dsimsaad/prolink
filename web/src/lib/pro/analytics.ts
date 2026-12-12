import { getServerSupabase } from "@/lib/auth/server-viewer";
import { getCachedReferenceMaps } from "@/lib/reference/reference-data";
import type { ProAnalyticsData } from "@/lib/analytics/types";
import {
  computeProfessionalAnalyticsFromData,
  type AnalyticsJobInput,
  type AnalyticsOfferInput,
  type AnalyticsReviewInput,
} from "./analytics-compute";

export {
  computeProfessionalAnalyticsFromData,
  type AnalyticsJobInput,
  type AnalyticsOfferInput,
  type AnalyticsReviewInput,
};

export async function fetchProfessionalAnalytics(
  professionalId: string
): Promise<ProAnalyticsData> {
  const [supabase, { categoryMap }] = await Promise.all([
    getServerSupabase(),
    getCachedReferenceMaps(),
  ]);

  const [offersRes, jobsRes, reviewsRes] = await Promise.all([
    supabase
      .from("offers")
      .select("id, job_id, price, status, created_at")
      .eq("professional_id", professionalId)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("jobs")
      .select(
        "id, category_id, status, professional_marked_done_at, updated_at, created_at"
      )
      .eq("assigned_professional_id", professionalId)
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase
      .from("reviews")
      .select("rating")
      .eq("professional_id", professionalId)
      .limit(500),
  ]);

  return computeProfessionalAnalyticsFromData({
    offers: (offersRes.data ?? []) as AnalyticsOfferInput[],
    jobs: (jobsRes.data ?? []) as AnalyticsJobInput[],
    reviews: (reviewsRes.data ?? []) as AnalyticsReviewInput[],
    categoryMap,
  });
}
