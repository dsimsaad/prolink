"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Compass, Search } from "lucide-react";
import { getOpportunityTravelHints } from "@/lib/api/professional";
import {
  formatBudgetRange,
  formatKarachiDate,
  formatPkr,
} from "@/lib/customer/format";
import { sortOpportunities } from "@/lib/pro/opportunity-sort";
import type {
  AreaOption,
  CategoryOption,
  OpportunityJobRow,
} from "@/lib/pro/types";
import type { MapOpportunityMarker } from "@/lib/geo/helpers";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, Pagination, type DataTableColumn } from "@/components/ui/data-table";
import { Checkbox, Input, Select } from "@/components/ui/form-controls";
import { StatusChip, UrgentMarker } from "@/components/ui/status-chip";
import { SegmentedControl } from "@/components/ui/tabs";

const PAGE_SIZE = 20;

interface OpportunitiesClientProps {
  initialJobs: OpportunityJobRow[];
  categories: CategoryOption[];
  areas: AreaOption[];
  myCategoryIds: number[];
  myAreaIds: number[];
}

export function OpportunitiesClient({
  initialJobs,
  categories,
  areas,
  myCategoryIds,
  myAreaIds,
}: OpportunitiesClientProps) {
  const router = useRouter();
  const [showAllMatches, setShowAllMatches] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [urgencyFilter, setUrgencyFilter] = useState<
    "all" | "urgent" | "normal"
  >("all");
  const [budgetFilter, setBudgetFilter] = useState<
    "all" | "under_5k" | "5k_20k" | "over_20k" | "open_budget"
  >("all");
  const [keyword, setKeyword] = useState("");
  const [hideQuoted, setHideQuoted] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [travelHints, setTravelHints] = useState<Record<string, number>>({});

  const myCategorySet = useMemo(
    () => new Set(myCategoryIds),
    [myCategoryIds]
  );
  const myAreaSet = useMemo(() => new Set(myAreaIds), [myAreaIds]);

  const orderedCategories = useMemo(() => {
    const mine: CategoryOption[] = [];
    const others: CategoryOption[] = [];
    for (const c of categories) {
      if (myCategorySet.has(c.id)) {
        mine.push(c);
      } else {
        others.push(c);
      }
    }
    return [...mine, ...others];
  }, [categories, myCategorySet]);

  const directRequestCount = useMemo(
    () => initialJobs.filter((j) => j.is_direct_request).length,
    [initialJobs]
  );

  const filteredJobs = useMemo(() => {
    const cleanQuery = keyword.trim().toLowerCase();

    const matches = initialJobs.filter((job) => {
      if (directOnly && !job.is_direct_request) {
        return false;
      }

      if (!showAllMatches && !job.is_direct_request) {
        if (myCategorySet.size > 0 && !myCategorySet.has(job.category_id)) {
          return false;
        }
        if (myAreaSet.size > 0 && !myAreaSet.has(job.area_id)) {
          return false;
        }
      }

      if (
        selectedCategoryId !== "all" &&
        job.category_id !== Number(selectedCategoryId)
      ) {
        return false;
      }

      if (
        selectedAreaId !== "all" &&
        job.area_id !== Number(selectedAreaId)
      ) {
        return false;
      }

      if (urgencyFilter !== "all" && job.urgency !== urgencyFilter) {
        return false;
      }

      if (hideQuoted && job.my_offer !== null) {
        return false;
      }

      if (budgetFilter !== "all") {
        const refBudget = job.budget_max ?? job.budget_min;
        if (budgetFilter === "open_budget") {
          if (refBudget !== null) return false;
        } else if (refBudget === null) {
          return false;
        } else if (budgetFilter === "under_5k" && refBudget >= 5000) {
          return false;
        } else if (
          budgetFilter === "5k_20k" &&
          (refBudget < 5000 || refBudget > 20000)
        ) {
          return false;
        } else if (budgetFilter === "over_20k" && refBudget <= 20000) {
          return false;
        }
      }

      if (cleanQuery.length > 0) {
        const hay = `${job.title} ${job.description} ${job.category_name} ${job.area_name}`.toLowerCase();
        if (!hay.includes(cleanQuery)) {
          return false;
        }
      }

      return true;
    });

    return sortOpportunities(matches);
  }, [
    initialJobs,
    showAllMatches,
    myCategorySet,
    myAreaSet,
    selectedCategoryId,
    selectedAreaId,
    urgencyFilter,
    hideQuoted,
    directOnly,
    budgetFilter,
    keyword,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const pageJobIdsKey = pageItems.map((j) => j.id).join(",");

  useEffect(() => {
    const ids = pageJobIdsKey ? pageJobIdsKey.split(",") : [];
    if (ids.length === 0) return;

    let active = true;
    void getOpportunityTravelHints(ids).then((hints) => {
      if (active) {
        setTravelHints(hints);
      }
    });
    return () => {
      active = false;
    };
  }, [pageJobIdsKey]);

  const mapMarkers: MapOpportunityMarker[] = useMemo(() => {
    const out: MapOpportunityMarker[] = [];
    for (const job of pageItems.slice(0, 50)) {
      if (
        typeof job.approx_lat === "number" &&
        typeof job.approx_lng === "number"
      ) {
        out.push({
          id: job.id,
          title: job.title,
          categoryName: job.category_name,
          urgency: job.urgency,
          lat: job.approx_lat,
          lng: job.approx_lng,
          href: `/pro/opportunities/${job.id}`,
        });
      }
    }
    return out;
  }, [pageItems]);

  const hasActiveFilters =
    showAllMatches ||
    selectedCategoryId !== "all" ||
    selectedAreaId !== "all" ||
    urgencyFilter !== "all" ||
    budgetFilter !== "all" ||
    keyword.trim().length > 0 ||
    hideQuoted ||
    directOnly;

  function resetFilters() {
    setShowAllMatches(false);
    setSelectedCategoryId("all");
    setSelectedAreaId("all");
    setUrgencyFilter("all");
    setBudgetFilter("all");
    setKeyword("");
    setHideQuoted(false);
    setDirectOnly(false);
    setPage(1);
  }

  const toolbar = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <Checkbox
            label="Show all categories and areas"
            checked={showAllMatches}
            onChange={(checked) => {
              setShowAllMatches(checked);
              setPage(1);
            }}
          />
          <Checkbox
            label="Hide jobs I already quoted"
            checked={hideQuoted}
            onChange={(checked) => {
              setHideQuoted(checked);
              setPage(1);
            }}
          />
          {directRequestCount > 0 && (
            <Checkbox
              label={`Direct requests only (${directRequestCount})`}
              checked={directOnly}
              onChange={(checked) => {
                setDirectOnly(checked);
                setPage(1);
              }}
            />
          )}
        </div>

        <SegmentedControl
          ariaLabel="Opportunities view"
          value={viewMode}
          onChange={setViewMode}
          options={[
            { key: "list", label: "List" },
            { key: "map", label: "Map" },
          ]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <label htmlFor="opp-search" className="sr-only">
            Keyword search
          </label>
          <Input
            id="opp-search"
            type="search"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
            placeholder="Keyword..."
            className="pl-9"
          />
        </div>

        <div>
          <label htmlFor="opp-category" className="sr-only">
            Trade category
          </label>
          <Select
            id="opp-category"
            value={selectedCategoryId}
            onChange={(e) => {
              setSelectedCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All categories</option>
            {orderedCategories.map((cat) => (
              <option key={cat.id} value={String(cat.id)}>
                {myCategorySet.has(cat.id)
                  ? `${cat.name} (Your skill)`
                  : cat.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="opp-area" className="sr-only">
            Service area
          </label>
          <Select
            id="opp-area"
            value={selectedAreaId}
            onChange={(e) => {
              setSelectedAreaId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Lahore areas</option>
            {areas.map((area) => (
              <option key={area.id} value={String(area.id)}>
                {myAreaSet.has(area.id)
                  ? `${area.name} (Your area)`
                  : area.name}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="opp-urgency" className="sr-only">
            Urgency
          </label>
          <Select
            id="opp-urgency"
            value={urgencyFilter}
            onChange={(e) => {
              setUrgencyFilter(
                e.target.value as "all" | "urgent" | "normal"
              );
              setPage(1);
            }}
          >
            <option value="all">All urgencies</option>
            <option value="urgent">Urgent only</option>
            <option value="normal">Standard only</option>
          </Select>
        </div>

        <div>
          <label htmlFor="opp-budget" className="sr-only">
            Customer budget
          </label>
          <Select
            id="opp-budget"
            value={budgetFilter}
            onChange={(e) => {
              setBudgetFilter(
                e.target.value as
                  | "all"
                  | "under_5k"
                  | "5k_20k"
                  | "over_20k"
                  | "open_budget"
              );
              setPage(1);
            }}
          >
            <option value="all">Any budget</option>
            <option value="under_5k">Under PKR 5,000</option>
            <option value="5k_20k">PKR 5,000 – 20,000</option>
            <option value="over_20k">Above PKR 20,000</option>
            <option value="open_budget">Open budget</option>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-muted)]">
        <span className="tabular-nums">
          {filteredJobs.length}{" "}
          {filteredJobs.length === 1 ? "opportunity" : "opportunities"} (urgent
          first, then newest)
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="font-medium text-[var(--primary)] hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>
    </div>
  );

  const columns: DataTableColumn<OpportunityJobRow>[] = [
    {
      key: "title",
      header: "Opportunity",
      sortable: true,
      sortValue: (j) => j.title,
      render: (job) => (
        <div className="min-w-0 max-w-md space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/pro/opportunities/${job.id}`}
              className="font-medium text-[var(--text)] hover:text-[var(--primary)] hover:underline"
            >
              {job.title}
            </Link>
            {job.is_direct_request && (
              <StatusChip status="direct" label="Direct request" />
            )}
            {job.urgency === "urgent" && <UrgentMarker />}
          </div>
          <p className="truncate text-xs text-[var(--text-muted)]">
            {job.category_name} · {job.area_name}
            {typeof travelHints[job.id] === "number"
              ? ` · about ${travelHints[job.id]} min from base`
              : ""}
            {job.my_offer
              ? ` · Quoted ${formatPkr(job.my_offer.price)}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (job) => (
        <span className="text-[var(--text-muted)]">
          {job.customer_first_name}
        </span>
      ),
    },
    {
      key: "budget",
      header: "Budget",
      align: "right",
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text)]">
          {formatBudgetRange(job.budget_min, job.budget_max)}
        </span>
      ),
    },
    {
      key: "offers",
      header: "Offers",
      align: "right",
      sortable: true,
      sortValue: (j) => j.active_offer_count,
      render: (job) => (
        <span className="tabular-nums text-[var(--text-muted)]">
          {job.active_offer_count}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (job) =>
        job.my_offer ? (
          <StatusChip status="pending" label="Quoted" />
        ) : (
          <StatusChip status={job.status} />
        ),
    },
    {
      key: "posted",
      header: "Posted",
      sortable: true,
      sortValue: (j) => j.created_at,
      render: (job) => (
        <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
          {formatKarachiDate(job.created_at)}
        </span>
      ),
    },
    {
      key: "action",
      header: "",
      align: "right",
      render: (job) => (
        <ButtonLink
          href={`/pro/opportunities/${job.id}`}
          variant={job.my_offer ? "secondary" : "primary"}
          size="sm"
        >
          {job.my_offer ? "View quote" : "Quote"}
        </ButtonLink>
      ),
    },
  ];

  if (viewMode === "map") {
    return (
      <div className="space-y-4">
        <Card>{toolbar}</Card>

        <Card className="space-y-4">
          <CardHeader
            title="Approximate job locations"
            description={`Showing ${mapMarkers.length} of ${pageItems.length} opportunities on this page`}
          />
          <DynamicMapPicker
            mode="view"
            areas={areas}
            markers={mapMarkers}
            onMarkerNavigate={(href) => router.push(href)}
            heightClassName="h-96"
          />
          {filteredJobs.length > PAGE_SIZE && (
            <Pagination
              page={safePage}
              pageSize={PAGE_SIZE}
              totalCount={filteredJobs.length}
              onPageChange={setPage}
              itemLabel="opportunities"
              className="px-0 pb-0"
            />
          )}
        </Card>
      </div>
    );
  }

  return (
    <DataTable
      columns={columns}
      rows={pageItems}
      getRowKey={(job) => job.id}
      toolbar={toolbar}
      hasActiveFilters={hasActiveFilters}
      onClearFilters={resetFilters}
      emptyState={{
        icon: <Compass className="h-6 w-6" />,
        title: "No matching opportunities",
        description: showAllMatches
          ? "No open customer jobs match your current filters right now."
          : "Enable 'Show all categories and areas' to view open requests across all of Lahore.",
        action: !showAllMatches ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowAllMatches(true)}
          >
            Show all categories and areas
          </Button>
        ) : undefined,
      }}
      renderMobileCard={(job) => (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {job.my_offer ? (
              <StatusChip
                status="pending"
                label={`Quoted ${formatPkr(job.my_offer.price)}`}
              />
            ) : (
              <StatusChip status={job.status} />
            )}
            {job.urgency === "urgent" && <UrgentMarker />}
          </div>

          <div>
            <Link
              href={`/pro/opportunities/${job.id}`}
              className="text-sm font-semibold text-[var(--text)] hover:text-[var(--primary)]"
            >
              {job.title}
            </Link>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {job.category_name} · {job.area_name}
              {typeof travelHints[job.id] === "number"
                ? ` · about ${travelHints[job.id]} min from base`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs tabular-nums text-[var(--text-muted)]">
              <strong className="font-medium text-[var(--text)]">
                {formatBudgetRange(job.budget_min, job.budget_max)}
              </strong>{" "}
              · {job.active_offer_count}{" "}
              {job.active_offer_count === 1 ? "offer" : "offers"}
            </span>
            <ButtonLink
              href={`/pro/opportunities/${job.id}`}
              variant={job.my_offer ? "secondary" : "primary"}
              size="sm"
            >
              {job.my_offer ? "View quote" : "Send offer"}
            </ButtonLink>
          </div>
        </div>
      )}
      pagination={{
        page: safePage,
        pageSize: PAGE_SIZE,
        totalCount: filteredJobs.length,
        onPageChange: setPage,
        itemLabel: "opportunities",
      }}
    />
  );
}
