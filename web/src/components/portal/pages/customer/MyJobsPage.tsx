import { Inbox,PlusCircle,Search } from 'lucide-react';
import React,{ useEffect,useState } from 'react';
import { Button } from '../../components/ui/Button';
import { StatusChip } from '../../components/ui/StatusChip';
import { api } from '../../services/api';
import { marketplaceStore,useMarketplace } from '../../store/marketplaceStore';
import type { Job } from '../../types';

export const MyJobsPage: React.FC = () => {
  const { currentUser } = useMarketplace();
  const [activeTab, setActiveTab] = useState<string>('all');
  const [search, setSearch] = useState('');

  const customerId = currentUser?.id || 'cust-1';
  const [allCustomerJobs, setAllCustomerJobs] = useState<Job[]>([]);
  useEffect(() => {
    let active = true;
    api.getJobs().then(jobs => { if (active) setAllCustomerJobs(jobs.filter(job => job.customerId === customerId || job.customerId === 'cust-1')); });
    return () => { active = false; };
  }, [customerId]);

  const tabs: { id: string; label: string; count: number }[] = [
    { id: 'all', label: 'All Jobs', count: allCustomerJobs.length },
    { id: 'open', label: 'Open', count: allCustomerJobs.filter(j => j.status === 'open').length },
    { id: 'offers_received', label: 'Offers Received', count: allCustomerJobs.filter(j => j.status === 'offers_received').length },
    { id: 'in_progress', label: 'In Progress', count: allCustomerJobs.filter(j => j.status === 'in_progress').length },
    { id: 'completed', label: 'Completed', count: allCustomerJobs.filter(j => j.status === 'completed').length },
    { id: 'cancelled', label: 'Cancelled', count: allCustomerJobs.filter(j => j.status === 'cancelled').length }
  ];

  const filteredJobs = allCustomerJobs.filter(j => {
    if (activeTab !== 'all' && j.status !== activeTab) return false;
    if (search && !j.title.toLowerCase().includes(search.toLowerCase()) && !j.category.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--ink)]">My Posted Jobs</h1>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Monitor real-time offers, track hired artisans, and review completed work.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => marketplaceStore.navigate('/user/post-job')}
          className="font-bold self-start sm:self-auto shadow-xs"
        >
          <PlusCircle className="w-4 h-4 mr-1.5" />
          Post New Job
        </Button>
      </div>

      {/* Tabs & Search Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] pb-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === t.id
                  ? 'bg-[var(--brand)] !text-white text-white shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-tint)]'
              }`}
            >
              <span>{t.label}</span>
              <span className={`ml-1.5 text-[10px] px-1.5 py-0.2 rounded-full ${
                activeTab === t.id ? 'bg-white/20 text-white' : 'bg-[var(--brand-soft)] text-[var(--brand)]'
              }`}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or category..."
            className="w-full sm:w-64 h-9 pl-8 pr-3 text-xs bg-[var(--surface-tint)] border border-[var(--border)] rounded-xl focus:outline-none focus:ring-1 focus:ring-[var(--brand)]"
          />
          <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 top-3 pointer-events-none" />
        </div>
      </div>

      {/* Jobs List */}
      {filteredJobs.length === 0 ? (
        <div className="text-center py-12 bg-white border border-[var(--border)] rounded-2xl shadow-xs space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center mx-auto">
            <Inbox className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--ink)]">No jobs match your filter</h3>
          <p className="text-xs text-[var(--muted)] max-w-sm mx-auto">
            Try switching tabs or clear your search query to view your service history.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setActiveTab('all'); setSearch(''); }}
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredJobs.map((job) => (
            <div
              key={job.id}
              onClick={() => marketplaceStore.navigate(`/user/jobs/${job.id}`)}
              className="bg-white border border-[var(--border)] rounded-2xl p-5 hover:border-[var(--brand)] shadow-xs hover:shadow-md transition-all cursor-pointer space-y-3 group"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <StatusChip status={job.status} />
                    <span className="text-[11px] font-semibold text-[var(--brand)] bg-[var(--brand-soft)] px-2 py-0.5 rounded-full">
                      {job.category}
                    </span>
                    <span className="text-xs text-[var(--border-strong)] font-mono">#{job.id}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[var(--ink)] group-hover:text-[var(--brand)] transition-colors">
                    {job.title}
                  </h3>
                </div>

                <div className="text-right">
                  <span className="text-sm font-extrabold text-[var(--ink)] tabular-nums">
                    PKR {job.budgetMin.toLocaleString()} - {job.budgetMax.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-[var(--muted)] block">
                    📍 {job.area}, {job.city}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[var(--muted)] line-clamp-2 leading-relaxed">
                {job.description}
              </p>

              <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-xs">
                <div className="flex items-center gap-4 text-[var(--muted)]">
                  <span>Timing: <strong className="text-[var(--ink)]">{job.dateScheduled}</strong></span>
                  <span>·</span>
                  <span>Offers: <strong className="text-[var(--brand)]">{job.offersCount} received</strong></span>
                  {job.hiredProName && (
                    <>
                      <span>·</span>
                      <span>Assigned: <strong className="text-[var(--brand)]">{job.hiredProName}</strong></span>
                    </>
                  )}
                </div>

                <span className="text-xs font-semibold text-[var(--brand)] flex items-center gap-0.5 group-hover:underline">
                  View Details & Offers →
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
