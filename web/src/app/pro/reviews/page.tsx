import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ExternalLink, MessageSquare } from "lucide-react";
import { createClient } from "@/utils/supabase/server";
import { fetchProfessionalReviews } from "@/lib/pro/queries";
import { formatKarachiDateTime } from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatCard } from "@/components/ui/stat-card";

export default async function ProfessionalReviewsPage() {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in?next=/pro/reviews");
  }

  const { reviews, ratingCount, avgRating } = await fetchProfessionalReviews(
    user.id
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews"
        titleKey="pro.reviews.title"
        description="Ratings left by customers after confirming job completion."
        descriptionKey="pro.reviews.description"
      />

      <section
        aria-label="Rating summary"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        <StatCard
          label="Average rating"
          value={
            ratingCount > 0 && avgRating !== null
              ? `${avgRating.toFixed(1)} / 5`
              : "New"
          }
          caption={
            ratingCount > 0
              ? `Based on ${ratingCount} ${ratingCount === 1 ? "review" : "reviews"}`
              : "No reviews received yet"
          }
        />
        <StatCard
          label="Total reviews"
          value={ratingCount}
          caption="Confirmed job reviews"
        />
      </section>

      {reviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageSquare className="h-6 w-6" />}
            title="No customer reviews yet"
            description='Until you receive your first customer review, your profile displays "New" rather than a synthetic rating.'
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {reviews.map((rev) => (
            <Card key={rev.id} className="space-y-3">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <RatingDisplay singleRating={rev.rating} />
                    <span className="text-[13px] text-[var(--text-muted)]">
                      by{" "}
                      <strong className="font-medium text-[var(--text)]">
                        {rev.reviewer_name}
                      </strong>
                    </span>
                  </div>
                  <h2 className="text-sm font-semibold text-[var(--text)]">
                    <Link
                      href={`/pro/jobs/${rev.job_id}`}
                      className="hover:text-[var(--primary)] hover:underline"
                    >
                      {rev.job_title}
                    </Link>
                  </h2>
                </div>

                <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span className="tabular-nums">
                    {formatKarachiDateTime(rev.created_at)}
                  </span>
                  <Link
                    href={`/pro/jobs/${rev.job_id}`}
                    className="inline-flex items-center gap-1 font-medium text-[var(--primary)] hover:underline"
                  >
                    <span>Open job</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {rev.comment ? (
                <p className="border-s-2 border-[var(--border)] ps-3 text-sm leading-relaxed text-[var(--text)]">
                  {rev.comment}
                </p>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  Customer did not include a written comment.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
