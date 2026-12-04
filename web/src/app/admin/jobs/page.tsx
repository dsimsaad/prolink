"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Briefcase, Search, X } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import {
  fetchAdminAreas,
  fetchAdminCategories,
  fetchAdminJobs,
} from "@/lib/admin/queries";
import { searchAdminJobs } from "@/lib/api/admin";
import type {
  AdminCategoryRow,
  AdminJobRow,
  JobStatus,
} from "@/lib/admin/types";
import { PageHeader } from "@/components/shell/page-header";
import { ButtonLink } from "@/components/ui/button";
import {
  DataTable,
  useDebouncedValue,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { Input, Select } from "@/components/ui/form-controls";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";

const JOB_STATUS_OPTIONS: JobStatus[] = [
  "Draft",
  "Open",
  "Offers received",
  "Assigned",
  "In progress",
  "Completed",
  "Cancelled",
  "Expired",
  "Disputed",
];

export default function AdminJobsPage() {
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword, 300);

  const [statusFilter, setStatusFilter] = useState<JobStatus | "">("");
  const [categoryFilter, setCategoryFilter] = useState<number | "">("");
  const [areaFilter, setAreaFilter] = useState<number | "">("");
  const [urgencyFilter, setUrgencyFilter] = useState<"normal" | "urgent" | "">(
    ""
  );
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [filterJobIds, setFilterJobIds] = useState<string[] | null>(null);
  const [categories, setCategories] = useState<AdminCategoryRow[]>([]);
  const [areas, setAreas] = useState<
    { id: number; name: string; city: string }[]
  >([]);

  const [rows, setRows] = useState<AdminJobRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    void Promise.all([
      fetchAdminCategories(supabase),
      fetchAdminAreas(supabase),
    ])
      .then(([cats, areaRows]) => {
        setCategories(cats);
        setAreas(areaRows);
      })
      .catch(() => {
        // Keep filter dropdowns empty if metadata cannot be loaded.
      });
  }, []);

  useEffect(() => {
    let active = true;
    const trimmed = debouncedKeyword.trim();
    const timer = setTimeout(() => {
      if (!trimmed) {
        if (active) setFilterJobIds(null);
        return;
      }

      void searchAdminJobs(trimmed)
        .then((ids) => {
          if (!active) return;
          setFilterJobIds(ids);
          setPage(1);
        })
        .catch(() => {
          if (!active) return;
          setFilterJobIds(null);
        });
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [debouncedKeyword]);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const result = await fetchAdminJobs(supabase, {
        status: statusFilter,
        categoryId: categoryFilter,
        areaId: areaFilter,
        urgency: urgencyFilter,
        fromDate: fromDate || undefined,
        toDate: toDate ? `${toDate}T23:59:59Z` : undefined,
        filterJobIds,
        page,
        pageSize: 20,
      });
      setRows(result.rows);
      setTotalCount(result.totalCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load jobs.");
    } finally {
      setLoading(false);
    }
  }, [
    statusFilter,
    categoryFilter,
    areaFilter,
    urgencyFilter,
    fromDate,
    toDate,
    filterJobIds,
    page,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadJobs();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadJobs]);

  const hasActiveFilters = Boolean(
    keyword.trim() ||
      statusFilter ||
      categoryFilter !== "" ||
      areaFilter !== "" ||
      urgencyFilter ||
      fromDate ||
      toDate
  );

  function clearFilters() {
    setKeyword("");
    setStatusFilter("");
    setCategoryFilter("");
    setAreaFilter("");
    setUrgencyFilter("");
    setFromDate("");
    setToDate("");
    setFilterJobIds(null);
    setPage(1);
  }

  const columns: DataTableColumn<AdminJobRow>[] = [
    {
      key: "title",
      header: "Job",
      render: (job) => (
        <div className="min-w-0 max-w-sm space-y-0.5">
          <Link
            href={`/admin/jobs/${job.id}`}
            className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
          >
            {job.title}
          </Link>
          <p className="line-clamp-1 text-xs text-[var(--text-muted)]">
            {job.description}
          </p>
        </div>
      ),
    },
    {
      key: "location",
      header: "Category and area",
      render: (job) => (
        <div className="text-xs">
          <p className="font-medium text-[var(--text)]">{job.category_name}</p>
          <p className="text-[var(--text-muted)]">{job.area_name}</p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (job) => <span>{job.customer_name}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (job) => <StatusChip status={job.status} />,
    },
    {
      key: "urgency",
      header: "Urgency",
      render: (job) =>
        job.urgency === "urgent" ? (
          <UrgentMarker />
        ) : (
          <span className="text-xs text-[var(--text-muted)]">Normal</span>
        ),
    },
    {
      key: "created",
      header: "Created",
      render: (job) => (
        <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-muted)]">
          {new Date(job.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (job) => (
        <ButtonLink href={`/admin/jobs/${job.id}`} variant="secondary" size="sm">
          Inspect
        </ButtonLink>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jobs"
        titleKey="admin.jobs.title"
        description="Filter marketplace jobs by status, category, area, urgency, or date range."
        descriptionKey="admin.jobs.description"
      />

      <DataTable
        dense
        columns={columns}
        rows={rows}
        getRowKey={(j) => j.id}
        loading={loading}
        error={error}
        onRetry={() => void loadJobs()}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
        emptyState={{
          icon: <Briefcase className="h-6 w-6" />,
          title: "No jobs found",
          description: "Submitted customer jobs will appear here.",
        }}
        toolbar={
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full max-w-md">
                <label htmlFor="admin-job-keyword" className="sr-only">
                  Keyword search jobs
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <Input
                  id="admin-job-keyword"
                  type="search"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="Keyword search (e.g. inverter, leak, geyser)"
                  className="pl-9 pr-8"
                />
                {keyword && (
                  <button
                    type="button"
                    aria-label="Clear keyword search"
                    onClick={() => {
                      setKeyword("");
                      setFilterJobIds(null);
                      setPage(1);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[13px] font-medium text-[var(--primary)] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
              <div>
                <label
                  htmlFor="filter-job-status"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Status
                </label>
                <Select
                  id="filter-job-status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as JobStatus | "");
                    setPage(1);
                  }}
                >
                  <option value="">All statuses</option>
                  {JOB_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="filter-job-category"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Category
                </label>
                <Select
                  id="filter-job-category"
                  value={categoryFilter === "" ? "" : String(categoryFilter)}
                  onChange={(e) => {
                    setCategoryFilter(
                      e.target.value ? Number(e.target.value) : ""
                    );
                    setPage(1);
                  }}
                >
                  <option value="">All categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="filter-job-area"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Area
                </label>
                <Select
                  id="filter-job-area"
                  value={areaFilter === "" ? "" : String(areaFilter)}
                  onChange={(e) => {
                    setAreaFilter(e.target.value ? Number(e.target.value) : "");
                    setPage(1);
                  }}
                >
                  <option value="">All areas</option>
                  {areas.map((a) => (
                    <option key={a.id} value={String(a.id)}>
                      {a.name} ({a.city})
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label
                  htmlFor="filter-job-urgency"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  Urgency
                </label>
                <Select
                  id="filter-job-urgency"
                  value={urgencyFilter}
                  onChange={(e) => {
                    setUrgencyFilter(
                      e.target.value as "normal" | "urgent" | ""
                    );
                    setPage(1);
                  }}
                >
                  <option value="">All urgencies</option>
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </div>

              <div>
                <label
                  htmlFor="filter-job-from"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  From date
                </label>
                <Input
                  id="filter-job-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="filter-job-to"
                  className="mb-1 block text-xs font-medium text-[var(--text-muted)]"
                >
                  To date
                </label>
                <Input
                  id="filter-job-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </div>
        }
        renderMobileCard={(job) => (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={job.status} />
              {job.urgency === "urgent" && <UrgentMarker />}
            </div>
            <Link
              href={`/admin/jobs/${job.id}`}
              className="block text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
            >
              {job.title}
            </Link>
            <p className="text-xs text-[var(--text-muted)]">
              {job.category_name} · {job.area_name} · {job.customer_name}
            </p>
            <ButtonLink
              href={`/admin/jobs/${job.id}`}
              variant="secondary"
              size="sm"
            >
              Inspect
            </ButtonLink>
          </div>
        )}
        pagination={{
          page,
          pageSize: 20,
          totalCount,
          onPageChange: setPage,
          itemLabel: "jobs",
        }}
      />
    </div>
  );
}
