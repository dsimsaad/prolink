import {
AlertCircle,
Award,
CheckCircle2,
ChevronRight,
Clock,
Download,
MessageSquare,
Phone,
PlusCircle,
Search
} from 'lucide-react';
import React,{ useState } from 'react';
import { ChartCard,CleanAreaChart,CleanBarChart,CleanDonutChart } from '../../components/charts/DashboardCharts';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { MetricItem,MetricsStrip } from '../../components/ui/MetricsStrip';
import { RatingStars } from '../../components/ui/RatingStars';
import { StatusChip } from '../../components/ui/StatusChip';
import { StylizedMap } from '../../components/visuals/StylizedMap';
import { MOCK_JOBS,MOCK_OFFERS,MOCK_USERS } from '../../data/mockData';
import { api } from '../../services/api';
import { marketplaceStore,useMarketplace } from '../../store/marketplaceStore';

export const CustomerOverview: React.FC = () => {
  const { currentUser, compareOfferIds } = useMarketplace();
  const [selectedPeriod, setSelectedPeriod] = useState('30 days');
  const [tableSearch, setTableSearch] = useState('');
  const [tableFilter, setTableFilter] = useState('all');

  const customer = currentUser || MOCK_USERS[0];

  // Primary active job for tracker (Job 101 - Emergency UPS Breaker Tripping)
  const activeTrackerJob = MOCK_JOBS.find(j => j.id === 'job-101') || MOCK_JOBS[0];

  // Latest offers waiting for review (Job 102 - Master Bathroom Leak)
  const waitingJob = MOCK_JOBS.find(j => j.id === 'job-102');
  const offersForWaitingJob = MOCK_OFFERS.filter(o => o.jobId === 'job-102' && o.status === 'pending');

  // KPI Metrics Strip
  const customerMetrics: MetricItem[] = [
    {
      id: 'active-jobs',
      label: 'Active Jobs',
      value: 2,
      delta: { value: '+1', direction: 'positive', timeframe: 'this week' },
      sparkline: [1, 2, 1, 3, 2, 2],
      onClick: () => marketplaceStore.navigate('/user/jobs')
    },
    {
      id: 'offers-waiting',
      label: 'Offers Waiting',
      value: 3,
      delta: { value: 'Ready to compare', direction: 'positive' },
      sparkline: [0, 1, 2, 4, 3],
      onClick: () => marketplaceStore.navigate('/user/jobs/job-102')
    },
    {
      id: 'completed-jobs',
      label: 'Completed Jobs',
      value: 9,
      delta: { value: '+2', direction: 'positive', timeframe: 'vs last mo' },
      sparkline: [4, 5, 6, 7, 8, 9],
      onClick: () => marketplaceStore.navigate('/user/jobs')
    },
    {
      id: 'total-spent',
      label: 'Total Spent',
      value: 'PKR 94.5k',
      delta: { value: 'Within budget', direction: 'neutral' },
      sparkline: [20, 35, 52, 68, 85, 94]
    },
    {
      id: 'avg-saving',
      label: 'Avg Saving vs Budget',
      value: '18.4%',
      delta: { value: '+3.2%', direction: 'positive' },
      sparkline: [12, 14, 15, 17, 18.4]
    },
    {
      id: 'first-offer-time',
      label: 'Avg Time to 1st Offer',
      value: '12 min',
      delta: { value: '-4 min', direction: 'positive', timeframe: 'faster' },
      sparkline: [25, 20, 16, 14, 12]
    }
  ];

  // Spending analytics data
  const spendingTrend = [
    { label: 'May', value: 12000 },
    { label: 'Jun', value: 16500 },
    { label: 'Jul', value: 14000 },
    { label: 'Aug', value: 24000 },
    { label: 'Sep', value: 19500 },
    { label: 'Oct', value: 8500 }
  ];

  const budgetVsActual = [
    { label: 'Electrical', primary: 4400, secondary: 5000 },
    { label: 'Cleaning', primary: 5500, secondary: 6500 },
    { label: 'Plumbing', primary: 4200, secondary: 6000 },
    { label: 'Carpentry', primary: 4200, secondary: 5500 }
  ];

  const categoryBreakdown = [
    { label: 'Electrical', value: 34500, color: 'var(--brand)' },
    { label: 'Plumbing', value: 24000, color: 'var(--brand-highlight)' },
    { label: 'Cleaning', value: 22000, color: 'var(--brand-highlight)' },
    { label: 'Carpentry', value: 14000, color: 'var(--brand-soft-border)' }
  ];

  // Filtered Job History Table
  const allCustomerJobs = MOCK_JOBS.filter(j => j.customerId === customer.id || j.customerId === 'cust-1');
  const filteredJobs = allCustomerJobs.filter(j => {
    if (tableFilter !== 'all' && j.status !== tableFilter) return false;
    if (tableSearch && !j.title.toLowerCase().includes(tableSearch.toLowerCase())) return false;
    return true;
  });

  const handleExportCsv = () => {
    const csvContent = "data:text/csv;charset=utf-8,"
      + ["Job ID,Title,Category,City,Status,Budget"].join(",") + "\n"
      + filteredJobs.map(e => `${e.id},"${e.title}",${e.category},${e.city},${e.status},PKR ${e.budgetMin}-${e.budgetMax}`).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `ProLink_Jobs_Export_${customer.name.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    marketplaceStore.addToast('CSV Exported', `${filteredJobs.length} job records downloaded.`, 'success');
  };

  return (
    <div className="space-y-8">
      {/* 1. Header with greeting and subtle line-pattern background */}
      <div className="bg-[var(--surface-tint)] border border-[var(--border)] rounded-[12px] p-6 lg:p-8 bg-grid-subtle flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--brand-highlight)]" />
            <span className="text-xs font-semibold text-[var(--brand)] uppercase tracking-wider">
              Customer Operations Dashboard
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] tracking-tight">
            Welcome back, {customer.name}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--muted)]">
            You have <strong>1 job currently in progress</strong> and <strong>3 new offers</strong> awaiting your review in Sector F-7.
          </p>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="primary"
            size="md"
            onClick={() => marketplaceStore.navigate('/user/post-job')}
            className="font-bold shadow-xs"
          >
            <PlusCircle className="w-4 h-4 mr-1.5" />
            Post a Job
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => marketplaceStore.navigate('/user/jobs/job-102')}
            className="font-semibold text-xs"
          >
            Compare Offers ({offersForWaitingJob.length})
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => marketplaceStore.navigate('/user/jobs')}
            className="font-semibold text-xs hidden sm:inline-flex"
          >
            Rebook Past Pro
          </Button>
        </div>
      </div>

      {/* 2. Action-Needed Banner */}
      {waitingJob && (
        <div className="p-4 sm:p-5 bg-[var(--surface-cream)] border border-[var(--accent-border)] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[var(--warning-soft)] flex items-center justify-center text-[var(--accent-ink)] shrink-0 mt-0.5 sm:mt-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[var(--warning)]">
                  Action Needed: Offers Awaiting Selection
                </span>
                <span className="text-[10px] bg-[var(--accent-border)] text-[var(--accent-badge-fg)] px-1.5 py-0.2 rounded font-mono">
                  Job #{waitingJob.id}
                </span>
              </div>
              <p className="text-xs text-[var(--accent-badge-fg)] mt-0.5">
                &quot;{waitingJob.title}&quot; has 3 local proposals starting from PKR 3,600. Inspect offers before pro availability expires.
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => marketplaceStore.navigate(`/user/jobs/${waitingJob.id}`)}
            className="bg-[var(--accent-ink)] hover:bg-[var(--warning)] text-white shrink-0 font-bold self-start sm:self-auto text-xs"
          >
            Review & Accept Offers →
          </Button>
        </div>
      )}

      {/* 3. KPI Metrics Strip */}
      <MetricsStrip
        metrics={customerMetrics}
        selectedPeriod={selectedPeriod}
        onPeriodChange={setSelectedPeriod}
      />

      {/* 4. Active Job Tracker (Live GPS route & ETA) */}
      <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
          <div>
            <div className="flex items-center gap-2">
              <StatusChip status="in_progress" />
              <span className="text-xs text-[var(--brand)] font-semibold">Active Technician Dispatch</span>
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[var(--ink)] mt-1">
              {activeTrackerJob.title}
            </h3>
            <span className="text-xs text-[var(--muted)]">
              📍 Destination: {activeTrackerJob.address || 'Sector F-7/2, Islamabad'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => marketplaceStore.addToast('Calling Professional...', 'Connecting to +92 300 5544112 via secure gateway.', 'info')}
              className="text-xs font-semibold"
            >
              <Phone className="w-3.5 h-3.5 mr-1 text-[var(--brand)]" />
              Call Pro
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => marketplaceStore.navigate(`/user/jobs/${activeTrackerJob.id}`)}
              className="text-xs font-semibold"
            >
              <MessageSquare className="w-3.5 h-3.5 mr-1" />
              Job Chat & Log
            </Button>
          </div>
        </div>

        {/* Tracker split: Map + Pro Info */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-7">
            <StylizedMap
              city="Islamabad"
              showRoute={true}
              routeEta="18 mins"
              height={260}
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            {/* Pro Card */}
            <div className="p-4 bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Avatar
                    src={activeTrackerJob.hiredProAvatar}
                    name={activeTrackerJob.hiredProName || 'Tariq Mehmood'}
                    size="md"
                    isVerified={true}
                    isOnline={true}
                  />
                  <div>
                    <h4 className="text-xs font-bold text-[var(--ink)]">
                      {activeTrackerJob.hiredProName || 'Tariq Mehmood'}
                    </h4>
                    <p className="text-[11px] text-[var(--brand)] font-medium">Master Electrician · Top Rated</p>
                    <RatingStars rating={4.94} totalReviews={182} size="sm" />
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-[var(--brand)] tabular-nums">PKR 4,400</span>
                  <span className="text-[10px] text-[var(--muted)] block">Agreed Quote</span>
                </div>
              </div>

              {/* Status Note */}
              <div className="p-2.5 bg-white border border-[var(--border)] rounded-lg text-xs text-[var(--body)] space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--ink)]">
                  <Clock className="w-3.5 h-3.5 text-[var(--brand)]" />
                  <span>En Route · ETA 18 minutes</span>
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-snug">
                  &quot;Arriving via Jinnah Avenue. Tool kit and replacement Schneider 40A breakers ready.&quot;
                </p>
              </div>
            </div>

            {/* Stepper Steps */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-[var(--brand)] font-semibold">
                <CheckCircle2 className="w-4 h-4 text-[var(--brand-highlight)]" />
                <span>Job confirmed &amp; professional assigned</span>
              </div>
              <div className="flex items-center gap-2 text-[var(--brand)] font-semibold">
                <CheckCircle2 className="w-4 h-4 text-[var(--brand-highlight)]" />
                <span>Technician dispatched on GPS</span>
              </div>
              <div className="flex items-center gap-2 text-[var(--muted)]">
                <span className="w-4 h-4 rounded-full border border-[var(--border)] flex items-center justify-center text-[10px]">3</span>
                <span>Work execution & safety inspection</span>
              </div>
              <div className="flex items-center gap-2 text-[var(--muted)]">
                <span className="w-4 h-4 rounded-full border border-[var(--border)] flex items-center justify-center text-[10px]">4</span>
                <span>Client review & direct payment</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Offers Inbox (Latest offers with compare action) */}
      <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              Latest Offers Inbox ({offersForWaitingJob.length})
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Review incoming quotes for your active request: &quot;{waitingJob?.title}&quot;
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              // Select all waiting offers for compare
              offersForWaitingJob.forEach(o => {
                if (!compareOfferIds.includes(o.id)) {
                  marketplaceStore.toggleCompareOffer(o.id);
                }
              });
              marketplaceStore.setCompareDrawerOpen(true);
            }}
            className="text-xs font-semibold"
          >
            Compare All 3 Side-by-Side
          </Button>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {offersForWaitingJob.map((off) => {
            const isComparing = compareOfferIds.includes(off.id);

            return (
              <div
                key={off.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <Avatar src={off.proAvatar} name={off.proName} size="md" isVerified={true} />
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-[var(--ink)]">{off.proName}</h4>
                      <RatingStars rating={off.proRating} totalReviews={off.proReviewCount} size="sm" />
                      {off.isBestMatch && (
                        <span className="px-2 py-0.2 bg-[var(--brand)] !text-white text-white text-[10px] font-bold rounded-full flex items-center gap-1">
                          <Award className="w-3 h-3 !text-white text-white" />
                          <span className="!text-white text-white">BEST MATCH</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--body)] line-clamp-2 max-w-xl">
                      &quot;{off.message}&quot;
                    </p>
                    <div className="flex items-center gap-3 text-[11px] text-[var(--muted)] pt-0.5">
                      <span>Arrival: <strong>{off.arrivalTimeEstimate}</strong></span>
                      <span>·</span>
                      <span>Visit fee: <strong>{off.inspectionFeePKR === 0 ? 'FREE' : `PKR ${off.inspectionFeePKR}`}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 self-end md:self-auto">
                  <div className="text-right">
                    <span className="text-base font-extrabold text-[var(--brand)] tabular-nums">
                      PKR {off.totalEstimatePKR.toLocaleString()}
                    </span>
                    <span className="text-[10px] text-[var(--muted)] block">Estimated Total</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => marketplaceStore.toggleCompareOffer(off.id)}
                    className={`h-9 px-3.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                      isComparing
                        ? 'bg-[var(--brand)] !text-white text-white border-[var(--brand)] shadow-2xs'
                        : 'bg-white text-[var(--ink)] border-[var(--border)] hover:bg-[var(--surface-tint)]'
                    }`}
                  >
                    {isComparing ? '✓ Comparing' : '+ Compare'}
                  </button>

                  <Button
                    variant="primary"
                    size="sm"
                    onClick={async () => {
                      await api.acceptOffer(off.id);
                      marketplaceStore.addToast('Offer Accepted! 🤝', 'Job assigned to ' + off.proName, 'success');
                      marketplaceStore.navigate(`/user/jobs/${off.jobId}`);
                    }}
                    className="font-bold text-xs"
                  >
                    Accept Offer
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Spending Analytics Grid (Area Chart, Donut, Budget vs Actual) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard title="Monthly Spending Trend" subtitle="PKR spent on home maintenance">
          <CleanAreaChart data={spendingTrend} />
        </ChartCard>

        <ChartCard title="Expenditure by Category" subtitle="Distribution of completed services">
          <CleanDonutChart data={categoryBreakdown} />
        </ChartCard>

        <ChartCard title="Budget vs Final Quote" subtitle="Estimated savings per trade">
          <CleanBarChart data={budgetVsActual} />
        </ChartCard>
      </div>

      {/* 7. Job History Table with Search, Filter & CSV Export */}
      <div className="bg-white border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">Job Activity Ledger</h3>
            <p className="text-xs text-[var(--muted)]">All service requests logged for this property account</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search jobs..."
                className="h-9 pl-8 pr-3 text-xs bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl w-44 focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
              />
              <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-3 pointer-events-none" />
            </div>

            <select
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="h-9 px-3 text-xs bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl text-[var(--ink)] cursor-pointer focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="offers_received">Offers Received</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>

            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              className="text-xs"
            >
              <Download className="w-3.5 h-3.5 mr-1" />
              Export CSV
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-tint)] text-[var(--muted)] font-semibold">
                <th className="py-2.5 px-3">Job ID</th>
                <th className="py-2.5 px-3">Job Title & Category</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Assigned Pro</th>
                <th className="py-2.5 px-3 text-right">Budget Range</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filteredJobs.slice(0, 6).map((job) => (
                <tr
                  key={job.id}
                  onClick={() => marketplaceStore.navigate(`/user/jobs/${job.id}`)}
                  className="hover:bg-[var(--surface-tint)] transition-colors cursor-pointer group"
                >
                  <td className="py-3 px-3 font-mono text-[var(--muted)]">#{job.id}</td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-[var(--ink)] group-hover:text-[var(--brand)] transition-colors">
                      {job.title}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {job.category} · {job.city}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <StatusChip status={job.status} />
                  </td>
                  <td className="py-3 px-3 text-[var(--body)]">
                    {job.hiredProName ? (
                      <span className="font-semibold text-[var(--brand)]">{job.hiredProName}</span>
                    ) : (
                      <span className="text-[var(--border-strong)]">{job.offersCount} offers waiting</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums font-medium text-[var(--ink)]">
                    PKR {job.budgetMin.toLocaleString()} - {job.budgetMax.toLocaleString()}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <ChevronRight className="w-4 h-4 text-[var(--border-strong)] group-hover:text-[var(--brand)] inline-block" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
