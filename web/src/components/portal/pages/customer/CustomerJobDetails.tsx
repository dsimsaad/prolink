import {
ArrowLeft,
CheckCircle2,
Clock,
CreditCard,
Inbox
} from 'lucide-react';
import React,{ useEffect,useState } from 'react';
import { ReviewModal } from '../../components/layout/ReviewModal';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { RatingStars } from '../../components/ui/RatingStars';
import { StatusChip } from '../../components/ui/StatusChip';
import { StylizedMap } from '../../components/visuals/StylizedMap';
import { MOCK_JOBS } from '../../data/mockData';
import { api } from '../../services/api';
import { marketplaceStore,useMarketplace } from '../../store/marketplaceStore';
import { Job,Offer } from '../../types';

export const CustomerJobDetails: React.FC<{ jobId?: string }> = ({ jobId: propJobId }) => {
  const { currentPath, compareOfferIds } = useMarketplace();

  // Extract job ID from prop or URL
  const jobId = propJobId || currentPath.split('/').pop() || 'job-101';

  const [job, setJob] = useState<Job | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [offersSort, setOffersSort] = useState<'best' | 'price' | 'time' | 'rating'>('best');
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchJobData = async () => {
    setLoading(true);
    const fetchedJob = await api.getJobById(jobId);
    const fetchedOffers = await api.getOffersForJob(jobId);
    setJob(fetchedJob || MOCK_JOBS[0]);
    setOffers(fetchedOffers);
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.getJobById(jobId), api.getOffersForJob(jobId)]).then(([nextJob, nextOffers]) => { if (active) { setJob(nextJob); setOffers(nextOffers); setLoading(false); } });
    return () => { active = false; };
  }, [jobId]);

  if (!loading && !job) {
    return <section className="p-6"><h1>Job not found</h1><Button onClick={() => marketplaceStore.navigate('/user/jobs')}>Back to my jobs</Button></section>;
  }

  if (loading || !job) {
    return (
      <div className="space-y-4 max-w-5xl mx-auto py-8">
        <div className="h-8 w-48 bg-[var(--brand-soft)] animate-pulse rounded" />
        <div className="h-32 bg-white border border-[var(--border)] rounded-[10px] animate-pulse" />
      </div>
    );
  }

  // Handle Offer Accept
  const handleAcceptOffer = async (offerId: string) => {
    try {
      const { job: updated } = await api.acceptOffer(offerId);
      setJob(updated);
      await fetchJobData();
      marketplaceStore.addToast('Offer Accepted! 🤝', 'Job moved to In Progress. Technician notified.', 'success');
    } catch {
      marketplaceStore.addToast('Action failed', 'Could not accept offer', 'error');
    }
  };

  // Handle Review submission
  const handleReviewSubmit = async (review: { rating: number; tags: string[]; text: string }) => {
    try {
      const completed = await api.completeJobAndReview(job.id, review);
      setJob(completed);
      setReviewModalOpen(false);
      marketplaceStore.addToast('Job Completed & Reviewed! ⭐', 'Your review has been submitted.', 'success');
    } catch {
      marketplaceStore.addToast('Action failed', 'Could not submit review', 'error');
    }
  };

  // Sorted Offers
  const sortedOffers = [...offers].sort((a, b) => {
    if (offersSort === 'best') return (b.matchScore || 0) - (a.matchScore || 0);
    if (offersSort === 'price') return a.totalEstimatePKR - b.totalEstimatePKR;
    if (offersSort === 'rating') return b.proRating - a.proRating;
    return a.arrivalTimeEstimate.localeCompare(b.arrivalTimeEstimate);
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Breadcrumb & Back */}
      <div className="flex items-center justify-between">
        <button
          onClick={() => marketplaceStore.navigate('/user/jobs')}
          className="flex items-center gap-1.5 text-xs text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My Jobs</span>
        </button>
        <span className="text-xs text-[var(--border-strong)] font-mono">Job #{job.id}</span>
      </div>

      {/* Header Banner */}
      <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <StatusChip status={job.status} />
              <span className="text-xs font-semibold text-[var(--brand)] bg-[var(--brand-soft)] px-2 py-0.5 rounded-full">
                {job.category}
              </span>
              <span className="text-xs text-[var(--muted)]">
                Posted {new Date(job.createdAt).toLocaleDateString()}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink)]">
              {job.title}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {job.status === 'in_progress' && (
              <Button
                variant="primary"
                size="md"
                onClick={() => setReviewModalOpen(true)}
                className="font-bold shadow-xs text-xs"
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                Mark Completed & Review
              </Button>
            )}
          </div>
        </div>

        {/* Progress Timeline Stepper */}
        <div className="pt-3 border-t border-[var(--border)] grid grid-cols-5 text-center text-xs">
          <div className="space-y-1 text-[var(--brand)] font-semibold">
            <div className="w-5 h-5 rounded-full bg-[var(--brand)] text-white flex items-center justify-center text-[10px] mx-auto">✓</div>
            <div>Posted</div>
          </div>
          <div className={`space-y-1 ${job.offersCount > 0 ? 'text-[var(--brand)] font-semibold' : 'text-[var(--border-strong)]'}`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] mx-auto ${job.offersCount > 0 ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)]'}`}>
              {job.offersCount > 0 ? '✓' : '2'}
            </div>
            <div>Offers In ({job.offersCount})</div>
          </div>
          <div className={`space-y-1 ${job.hiredProId ? 'text-[var(--brand)] font-semibold' : 'text-[var(--border-strong)]'}`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] mx-auto ${job.hiredProId ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)]'}`}>
              {job.hiredProId ? '✓' : '3'}
            </div>
            <div>Hired</div>
          </div>
          <div className={`space-y-1 ${job.status === 'in_progress' || job.status === 'completed' ? 'text-[var(--brand)] font-semibold' : 'text-[var(--border-strong)]'}`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] mx-auto ${job.status === 'in_progress' || job.status === 'completed' ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)]'}`}>
              {job.status === 'in_progress' || job.status === 'completed' ? '✓' : '4'}
            </div>
            <div>In Progress</div>
          </div>
          <div className={`space-y-1 ${job.status === 'completed' ? 'text-[var(--brand)] font-semibold' : 'text-[var(--border-strong)]'}`}>
            <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] mx-auto ${job.status === 'completed' ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)]'}`}>
              {job.status === 'completed' ? '✓' : '5'}
            </div>
            <div>Completed</div>
          </div>
        </div>
      </div>

      {/* Main Grid: Details Left + Offers Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Job Info, Attachments, Map, Payment */}
        <div className="lg:col-span-5 space-y-6">
          {/* Job Details Card */}
          <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--ink)]">Job Scope & Budget</h3>
            <p className="text-xs text-[var(--body)] leading-relaxed">
              {job.description}
            </p>

            <div className="pt-2 border-t border-[var(--border)] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Expected Budget:</span>
                <span className="font-bold text-[var(--ink)] tabular-nums">
                  PKR {job.budgetMin.toLocaleString()} - {job.budgetMax.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Urgency:</span>
                <span className="font-semibold text-[var(--brand)] capitalize">{job.urgency}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Scheduled Timing:</span>
                <span className="font-medium text-[var(--ink)]">{job.dateScheduled}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--muted)]">Address:</span>
                <span className="font-medium text-[var(--ink)]">{job.address || `${job.area}, ${job.city}`}</span>
              </div>
            </div>
          </div>

          {/* Location on StylizedMap */}
          <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ink)]">Service Location</h3>
              <span className="text-xs text-[var(--brand)] font-medium">{job.city}</span>
            </div>
            <StylizedMap
              city={job.city}
              showRoute={job.status === 'in_progress'}
              routeEta={job.proWorkLog?.etaMinutes ? `${job.proWorkLog.etaMinutes} mins` : '18 mins'}
              height={200}
            />
          </div>

          {/* Payment Status Box */}
          <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ink)]">Booking &amp; Pricing</h3>
              <CreditCard className="w-4 h-4 text-[var(--brand)]" />
            </div>
            <div className="p-3 bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl space-y-1.5 text-xs">
              <div className="flex justify-between items-center font-semibold">
                <span className="text-[var(--body)]">Booking Status:</span>
                <span className={job.status === 'completed' ? 'text-[var(--brand-highlight)]' : 'text-[var(--brand)]'}>
                  {job.status === 'completed' ? 'Completed' : job.status === 'in_progress' ? 'In Progress' : 'Awaiting Booking'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-snug">
                Quotes are itemized upfront before work begins.
              </p>
            </div>
          </div>

          {/* Client Review (if already reviewed) */}
          {job.clientReview && (
            <div className="bg-[var(--brand-soft)] border border-[var(--brand-soft-border)] rounded-2xl shadow-xs p-5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--brand)]">Your Review for this Job</span>
                <RatingStars rating={job.clientReview.rating} size="sm" showNumber={false} />
              </div>
              <p className="text-[var(--brand-hover)] italic leading-relaxed">
                &quot;{job.clientReview.text}&quot;
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {job.clientReview.tags.map(t => (
                  <span key={t} className="px-2 py-0.5 bg-white text-[var(--brand)] rounded-full text-[10px] font-semibold">
                    ✓ {t}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Offers List & Comparison */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
              <div>
                <h3 className="text-base font-bold text-[var(--ink)]">
                  Incoming Offers ({offers.length})
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  Itemized proposals from local artisans matching this request
                </p>
              </div>

              {/* Sort selector */}
              <div className="flex items-center gap-1 text-xs">
                <span className="text-[var(--muted)]">Sort:</span>
                <select
                  value={offersSort}
                  onChange={(e) => setOffersSort(e.target.value as 'best' | 'price' | 'time' | 'rating')}
                  className="h-8 px-2.5 bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl text-xs font-semibold text-[var(--ink)] cursor-pointer"
                >
                  <option value="best">Best Match Score</option>
                  <option value="price">Lowest Price</option>
                  <option value="rating">Highest Rated</option>
                  <option value="time">Fastest Arrival</option>
                </select>
              </div>
            </div>

            {/* Offers List */}
            {offers.length === 0 ? (
              <div className="text-center py-12 space-y-2">
                <Inbox className="w-8 h-8 text-[var(--border-strong)] mx-auto" />
                <h4 className="text-xs font-bold text-[var(--ink)]">No offers submitted yet</h4>
                <p className="text-xs text-[var(--muted)]">Nearby pros have been alerted. Check back shortly.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {sortedOffers.map((off) => {
                  const isAccepted = off.status === 'accepted' || job.selectedOfferId === off.id;
                  const isComparing = compareOfferIds.includes(off.id);

                  return (
                    <div
                      key={off.id}
                      className={`p-4 rounded-xl border transition-all space-y-3 ${
                        isAccepted
                          ? 'border-[var(--brand)] bg-[var(--brand-soft)]/40'
                          : off.isBestMatch
                          ? 'border-[var(--brand-soft-border)] bg-[var(--surface-tint)]'
                          : 'border-[var(--border)] bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <Avatar src={off.proAvatar} name={off.proName} size="md" isVerified={true} isOnline={true} />
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-xs font-bold text-[var(--ink)]">{off.proName}</h4>
                              <RatingStars rating={off.proRating} totalReviews={off.proReviewCount} size="sm" />
                            </div>
                            <span className="text-[11px] text-[var(--brand)] font-medium">{off.proCategory || 'Skilled Pro'}</span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="text-base font-extrabold text-[var(--brand)] tabular-nums">
                            PKR {off.totalEstimatePKR.toLocaleString()}
                          </span>
                          <span className="text-[10px] text-[var(--muted)] block">Estimated Total</span>
                        </div>
                      </div>

                      {/* Message and details */}
                      <p className="text-xs text-[var(--body)] leading-relaxed italic">
                        &quot;{off.message}&quot;
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-xs">
                        <div className="flex items-center gap-3 text-[var(--muted)]">
                          <span className="flex items-center gap-1 font-medium text-[var(--ink)]">
                            <Clock className="w-3.5 h-3.5 text-[var(--brand)]" />
                            {off.arrivalTimeEstimate}
                          </span>
                          <span>·</span>
                          <span>Inspection: {off.inspectionFeePKR === 0 ? 'FREE' : `PKR ${off.inspectionFeePKR}`}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => marketplaceStore.toggleCompareOffer(off.id)}
                            className={`px-2.5 py-1 text-xs rounded-[6px] border cursor-pointer transition-colors ${
                              isComparing
                                ? 'bg-[var(--brand)] !text-white text-white border-[var(--brand)]'
                                : 'bg-white text-[var(--ink)] border-[var(--border)] hover:bg-[var(--surface-tint)]'
                            }`}
                          >
                            {isComparing ? '✓ Comparing' : '+ Compare'}
                          </button>

                          {job.status !== 'in_progress' && job.status !== 'completed' && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleAcceptOffer(off.id)}
                              className="text-xs font-bold"
                            >
                              Accept Offer
                            </Button>
                          )}

                          {isAccepted && (
                            <span className="px-2.5 py-1 bg-[var(--brand)] !text-white text-white font-bold text-xs rounded-[6px]">
                              Hired ✓
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Review Modal */}
      <ReviewModal
        isOpen={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        onSubmit={handleReviewSubmit}
        proName={job.hiredProName || 'Professional'}
        jobTitle={job.title}
      />
    </div>
  );
};
