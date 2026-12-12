import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, ExternalLink, MessageSquare, Star, ThumbsUp } from "lucide-react";
import { getCachedUser } from "@/lib/auth/server-viewer";
import { fetchProfessionalReviews } from "@/lib/pro/queries";
import {
  formatKarachiDateTime,
  formatKarachiMonthYear,
} from "@/lib/customer/format";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatCard } from "@/components/ui/stat-card";

export default async function ProfessionalReviewsPage() {
  const user = await getCachedUser();

  if (!user) {
    redirect("/sign-in?next=/pro/reviews");
  }

  const { reviews, ratingCount, avgRating } = await fetchProfessionalReviews(
    user.id
  );

  const fiveStarCount = reviews.filter((rev) => rev.rating === 5).length;
  const fiveStarPct =
    reviews.length > 0 ? Math.round((fiveStarCount / reviews.length) * 100) : 0;
  const withCommentCount = reviews.filter(
    (rev) => Boolean(rev.comment && rev.comment.trim().length > 0)
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews"
        titleKey="pro.reviews.title"
      />

      <section
        aria-label="Rating summary"
        className="grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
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
          icon={<Star className="h-4 w-4" aria-hidden="true" />}
          accent="amber"
        />
        <StatCard
          label="Total reviews"
          value={ratingCount}
          caption="Confirmed job reviews"
          icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
          accent="sky"
        />
        <StatCard
          label="5-star reviews"
          value={fiveStarCount}
          caption={
            reviews.length > 0
              ? `${fiveStarPct}% of all ratings`
              : "Top-rated jobs"
          }
          icon={<Award className="h-4 w-4" aria-hidden="true" />}
          accent="emerald"
        />
        <StatCard
          label="Written feedback"
          value={withCommentCount}
          caption={
            withCommentCount === 1
              ? "Review with comment"
              : "Reviews with comments"
          }
          icon={<ThumbsUp className="h-4 w-4" aria-hidden="true" />}
          accent="violet"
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
                      {rev.reviewer_name}
                    </span>
                  </div>
                  {rev.is_anonymous ? (
                    <div>
                      <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)]">
                        Verified Service
                      </span>
                    </div>
                  ) : (
                    <h2 className="text-sm font-semibold text-[var(--text)]">
                      {rev.job_id ? (
                        <Link
                          href={`/pro/jobs/${rev.job_id}`}
                          className="hover:text-[var(--primary)] hover:underline"
                        >
                          {rev.job_title ?? "Completed job"}
                        </Link>
                      ) : (
                        <span>{rev.job_title ?? "Completed job"}</span>
                      )}
                    </h2>
                  )}
                </div>

                <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span className="tabular-nums">
                    {rev.is_anonymous
                      ? formatKarachiMonthYear(rev.created_at)
                      : formatKarachiDateTime(rev.created_at)}
                  </span>
                  {!rev.is_anonymous && rev.job_id && (
                    <Link
                      href={`/pro/jobs/${rev.job_id}`}
                      className="group inline-flex items-center gap-1 font-medium text-[var(--primary)] transition-colors hover:text-[var(--primary-hover)]"
                    >
                      <span>Open job</span>
                      <ExternalLink
                        className="h-3 w-3 transition-transform duration-150 group-hover:translate-x-1 rtl:group-hover:-translate-x-1"
                        aria-hidden="true"
                      />
                    </Link>
                  )}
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
