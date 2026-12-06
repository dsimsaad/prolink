import { Award,Check,Clock,X } from 'lucide-react';
import React from 'react';
import { MOCK_OFFERS } from '../../data/mockData';
import { api } from '../../services/api';
import { marketplaceStore,useMarketplace } from '../../store/marketplaceStore';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { RatingStars } from '../ui/RatingStars';

export const CompareDrawer: React.FC = () => {
  const { compareOfferIds, compareDrawerOpen } = useMarketplace();

  if (!compareDrawerOpen || compareOfferIds.length === 0) return null;

  const offers = MOCK_OFFERS.filter(o => compareOfferIds.includes(o.id));

  const handleAccept = async (offerId: string) => {
    try {
      await api.acceptOffer(offerId);
      marketplaceStore.clearCompare();
      marketplaceStore.addToast('Offer Accepted! 🤝', 'Job status updated to In Progress. Professional notified.', 'success');
      marketplaceStore.navigate('/user/jobs/job-101');
    } catch {
      marketplaceStore.addToast('Action failed', 'Could not accept offer', 'error');
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 bg-white border-t-2 border-[var(--brand)] shadow-2xl rounded-t-3xl animate-in slide-in-from-bottom-4 duration-300">
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
        {/* Drawer Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--brand)]" />
            <h3 className="text-base font-bold text-[var(--ink)]">
              Side-by-Side Offer Comparison ({offers.length} selected)
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => marketplaceStore.clearCompare()}
              className="text-xs text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              Clear Selection
            </button>
            <button
              onClick={() => marketplaceStore.setCompareDrawerOpen(false)}
              className="p-1 rounded text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Comparison Grid */}
        <div className={`grid grid-cols-1 sm:grid-cols-${offers.length} gap-4`}>
          {offers.map((off) => (
            <div
              key={off.id}
              className={`p-4 rounded-2xl border flex flex-col justify-between space-y-4 ${
                off.isBestMatch
                  ? 'border-[var(--brand)] bg-[var(--surface-tint)]'
                  : 'border-[var(--border)] bg-white'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={off.proAvatar} name={off.proName} size="md" isVerified={true} />
                    <div>
                      <h4 className="text-xs font-bold text-[var(--ink)]">{off.proName}</h4>
                      <RatingStars rating={off.proRating} totalReviews={off.proReviewCount} size="sm" />
                    </div>
                  </div>
                  {off.isBestMatch && (
                    <span className="px-2 py-0.5 bg-[var(--brand)] !text-white text-white text-[10px] font-bold rounded-full flex items-center gap-1">
                      <Award className="w-3 h-3 !text-white text-white" />
                      <span className="!text-white text-white">BEST MATCH</span>
                    </span>
                  )}
                </div>

                {/* Offer Price Breakdown */}
                <div className="p-3 bg-white rounded-[8px] border border-[var(--border)] space-y-1.5 text-xs">
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Labor Service:</span>
                    <span className="tabular-nums font-medium text-[var(--ink)]">PKR {off.pricePKR.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Inspection Fee:</span>
                    <span className="tabular-nums font-medium text-[var(--ink)]">
                      {off.inspectionFeePKR === 0 ? 'FREE (PKR 0)' : `PKR ${off.inspectionFeePKR}`}
                    </span>
                  </div>
                  <div className="flex justify-between text-[var(--muted)]">
                    <span>Est. Materials:</span>
                    <span className="tabular-nums font-medium text-[var(--ink)]">PKR {off.materialsEstimatedPKR.toLocaleString()}</span>
                  </div>
                  <div className="pt-1.5 border-t border-[var(--border)] flex justify-between font-bold text-sm text-[var(--brand)]">
                    <span>Total Estimate:</span>
                    <span className="tabular-nums">PKR {off.totalEstimatePKR.toLocaleString()}</span>
                  </div>
                </div>

                <div className="space-y-1 text-xs text-[var(--body)]">
                  <div className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                    <Clock className="w-3.5 h-3.5 text-[var(--brand)]" />
                    <span>Arrival: {off.arrivalTimeEstimate}</span>
                  </div>
                  <p className="text-[11px] text-[var(--muted)] italic line-clamp-3 leading-relaxed">
                    &quot;{off.message}&quot;
                  </p>
                </div>
              </div>

              <div className="pt-2">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => handleAccept(off.id)}
                  className="w-full font-bold shadow-xs text-xs"
                >
                  <Check className="w-3.5 h-3.5 mr-1" />
                  Accept & Book Pro
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
