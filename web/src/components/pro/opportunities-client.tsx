"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Flame,
  MapPin,
  Search,
  Users,
} from "lucide-react";
import { getOpportunityTravelHints } from "@/lib/api/professional";
import {
  formatBudgetRange,
  formatKarachiDate,
  formatPkr,
} from "@/lib/customer/format";
import {
  getJobCardImage,
  getTradeTheme,
} from "@/lib/customer/marketplace-images";
import { sortOpportunities } from "@/lib/pro/opportunity-sort";
import type {
  AreaOption,
  CategoryOption,
  OpportunityJobRow,
} from "@/lib/pro/types";
import type { MapOpportunityMarker } from "@/lib/geo/helpers";
import { DynamicMapPicker } from "@/components/map/DynamicMapPicker";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox, Input, Select } from "@/components/ui/form-controls";
import { SegmentedControl } from "@/components/ui/tabs";

const PAGE_SIZE = 12;

interface OpportunitiesClientProps {
  initialJobs: OpportunityJobRow[];
  categories: CategoryOption[];
  areas: AreaOption[];
  myCategoryIds: number[];
  myAreaIds: number[];
}

export type JobSortBy =
  | "newest"
  | "nearest"
  | "price_high"
  | "price_low"
  | "urgent";

function OpportunityJobCard({
  job,
  travelMinutes,
}: {
  job: OpportunityJobRow;
  travelMinutes?: number;
}) {
  const theme = getTradeTheme(job.category_name);
  const coverSrc = getJobCardImage(job.category_name);
  const attachedPhotos = job.images ?? [];
  const customPhotoUrl =
    attachedPhotos.length > 0 && attachedPhotos[0]?.url
      ? attachedPhotos[0].url
      : null;
  const budgetText = formatBudgetRange(job.budget_min, job.budget_max);

  return (
    <Link
      href={`/pro/opportunities/${job.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-[var(--shadow-popover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      {/* Top image matching Find Professionals showcase cards */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-muted)]">
        {customPhotoUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={customPhotoUrl}
            alt={job.title}
            className="h-full w-full object-cover"
          />
        ) : (
          <Image
            src={coverSrc}
            alt={job.title}
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
          />
        )}

        {attachedPhotos.length > 0 && (
          <span className="absolute bottom-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-[var(--ink)]/80 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--surface-white)]">
            <Camera className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{attachedPhotos.length}</span>
          </span>
        )}

        {job.my_offer ? (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--warning-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ink)]" aria-hidden="true" />
            <span>Quoted {formatPkr(job.my_offer.price)}</span>
          </span>
        ) : job.is_direct_request ? (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-deep)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]" aria-hidden="true" />
            <span>Direct request</span>
          </span>
        ) : (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--success-border)] bg-[var(--success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--success)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
            <span>Open</span>
          </span>
        )}

        {job.urgency === "urgent" ? (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[var(--danger-soft)]/95 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--danger-fg-hover)]">
            <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Urgent</span>
          </span>
        ) : typeof travelMinutes === "number" ? (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[var(--surface-white)]/95 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--brand)]">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>~{travelMinutes} min</span>
          </span>
        ) : null}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex max-w-[65%] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${theme.badgeBg} ${theme.badgeText} ${theme.pillBorder}`}
            >
              {job.category_name}
            </span>
            <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              {formatKarachiDate(job.created_at)}
            </span>
          </div>

          <h3 className="truncate text-base font-semibold text-[var(--text)] group-hover:text-[var(--primary)]">
            {job.title}
          </h3>

          <p className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-[var(--text-muted)]">
            {job.description ||
              `${job.category_name} request posted by ${job.customer_first_name} in ${job.area_name}.`}
          </p>

          <p className="flex items-center gap-1 truncate text-xs text-[var(--text-muted)]">
            <MapPin
              className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]"
              aria-hidden="true"
            />
            <span className="truncate">
              {job.area_name}
              {job.urgency === "urgent" && typeof travelMinutes === "number"
                ? ` · ~${travelMinutes} min`
                : ""}
              {` · ${job.customer_first_name}`}
            </span>
          </p>
        </div>

        {/* Footer: offers & budget */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[var(--text-muted)]">
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {job.active_offer_count}{" "}
              {job.active_offer_count === 1 ? "offer" : "offers"}
            </span>
          </span>

          {budgetText !== "Open budget" ? (
            <span className="truncate text-xs font-semibold tabular-nums text-[var(--text)]">
              {budgetText}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
              <span>View job</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function OpportunitiesClient({
  initialJobs,
  categories,
  areas,
  myCategoryIds,
  myAreaIds,
}: OpportunitiesClientProps) {
  const router = useRouter();
  const [showAllMatches, setShowAllMatches] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [urgencyFilter, setUrgencyFilter] = useState<
    "all" | "urgent" | "normal"
  >("all");
  const [budgetFilter, setBudgetFilter] = useState<
    "all" | "under_5k" | "5k_20k" | "over_20k" | "open_budget"
  >("all");
  const [sortBy, setSortBy] = useState<JobSortBy>("newest");
  const [keyword, setKeyword] = useState("");
  const [hideQuoted, setHideQuoted] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [travelHints, setTravelHints] = useState<Record<string, number>>({});

  const marqueeViewportRef = useRef<HTMLDivElement>(null);
  const isMarqueePausedRef = useRef(false);
  const manualScrollUntilRef = useRef(0);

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

  // Build Popular Job cards for the continuous sliding carousel
  const marqueeBoxes = useMemo(() => {
    const countsByCategory = new Map<number, number>();
    for (const job of initialJobs) {
      countsByCategory.set(
        job.category_id,
        (countsByCategory.get(job.category_id) ?? 0) + 1
      );
    }

    return orderedCategories.map((cat) => {
      const count = countsByCategory.get(cat.id) ?? 0;
      return {
        key: `cat-${cat.id}`,
        categoryId: cat.id,
        categoryName: cat.name,
        title: cat.name,
        subtitle:
          count > 0
            ? `${count} open ${count === 1 ? "job" : "jobs"}`
            : "Browse open requests",
        jobCount: count,
        imageSrc: getJobCardImage(cat.name),
      };
    });
  }, [initialJobs, orderedCategories]);

  // Continuous smooth right-to-left glide with pause-on-hover and manual arrow stepping
  useEffect(() => {
    if (marqueeBoxes.length === 0) return;

    let frameId = 0;
    let lastTime = performance.now();
    let fractional = 0;

    const tick = (now: number) => {
      const delta = Math.min(now - lastTime, 100);
      lastTime = now;

      const el = marqueeViewportRef.current;
      if (
        el &&
        !isMarqueePausedRef.current &&
        now >= manualScrollUntilRef.current
      ) {
        fractional += (34 * delta) / 1000;
        if (fractional >= 1) {
          const wholePx = Math.floor(fractional);
          fractional -= wholePx;
          el.scrollLeft += wholePx;
          const halfWidth = el.scrollWidth / 2;
          if (halfWidth > 0 && el.scrollLeft >= halfWidth) {
            el.scrollLeft -= halfWidth;
          }
        }
      }

      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [marqueeBoxes.length]);

  function handleManualSlide(direction: "left" | "right") {
    const el = marqueeViewportRef.current;
    if (!el) return;

    const halfWidth = el.scrollWidth / 2;
    const step = el.clientWidth >= 768 ? 512 : 256;
    manualScrollUntilRef.current = performance.now() + 650;

    if (direction === "left") {
      if (halfWidth > 0 && el.scrollLeft < step) {
        el.scrollLeft += halfWidth;
      }
      el.scrollBy({ left: -step, behavior: "smooth" });
    } else {
      if (
        halfWidth > 0 &&
        el.scrollLeft + step >= halfWidth * 2 - el.clientWidth
      ) {
        el.scrollLeft -= halfWidth;
      }
      el.scrollBy({ left: step, behavior: "smooth" });
    }
  }

  function handleSelectPopularBox(categoryId: number) {
    const idStr = String(categoryId);
    if (selectedCategoryId === idStr) {
      setSelectedCategoryId("all");
    } else {
      setSelectedCategoryId(idStr);
      setShowAllMatches(true);
    }
    setPage(1);
  }

  const selectedCategoryName = useMemo(() => {
    if (selectedCategoryId === "all") return null;
    return (
      categories.find((c) => String(c.id) === selectedCategoryId)?.name ?? null
    );
  }, [categories, selectedCategoryId]);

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

    if (sortBy === "urgent") {
      return sortOpportunities(matches);
    }

    const list = [...matches];
    if (sortBy === "nearest") {
      return list.sort((a, b) => {
        const ta =
          typeof travelHints[a.id] === "number"
            ? travelHints[a.id]
            : myAreaSet.has(a.area_id)
              ? 15
              : 9999;
        const tb =
          typeof travelHints[b.id] === "number"
            ? travelHints[b.id]
            : myAreaSet.has(b.area_id)
              ? 15
              : 9999;
        if (ta !== tb) return ta - tb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    if (sortBy === "price_high") {
      return list.sort((a, b) => {
        const pa = a.budget_max ?? a.budget_min ?? -1;
        const pb = b.budget_max ?? b.budget_min ?? -1;
        if (pb !== pa) return pb - pa;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    if (sortBy === "price_low") {
      return list.sort((a, b) => {
        const pa = a.budget_min ?? a.budget_max ?? Number.MAX_SAFE_INTEGER;
        const pb = b.budget_min ?? b.budget_max ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }

    // Default: newest recent jobs first
    return list.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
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
    sortBy,
    travelHints,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredJobs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );
  const allJobIdsKey = useMemo(
    () =>
      initialJobs
        .slice(0, 50)
        .map((j) => j.id)
        .join(","),
    [initialJobs]
  );

  useEffect(() => {
    const ids = allJobIdsKey ? allJobIdsKey.split(",") : [];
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
  }, [allJobIdsKey]);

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
    !showAllMatches ||
    selectedCategoryId !== "all" ||
    selectedAreaId !== "all" ||
    urgencyFilter !== "all" ||
    budgetFilter !== "all" ||
    sortBy !== "newest" ||
    keyword.trim().length > 0 ||
    hideQuoted ||
    directOnly;

  function resetFilters() {
    setShowAllMatches(true);
    setSelectedCategoryId("all");
    setSelectedAreaId("all");
    setUrgencyFilter("all");
    setBudgetFilter("all");
    setSortBy("newest");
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
            { key: "list", label: "Cards" },
            { key: "map", label: "Map" },
          ]}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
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
          <label htmlFor="opp-sort" className="sr-only">
            Sort jobs by
          </label>
          <Select
            id="opp-sort"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as JobSortBy);
              setPage(1);
            }}
          >
            <option value="newest">Sort: Recent first</option>
            <option value="nearest">Sort: Nearest first</option>
            <option value="price_high">Sort: Highest price</option>
            <option value="price_low">Sort: Lowest price</option>
            <option value="urgent">Sort: Urgent first</option>
          </Select>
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
          {filteredJobs.length === 1 ? "job" : "jobs"}
          {selectedCategoryName ? ` in ${selectedCategoryName}` : ""}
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

  const popularJobsCarousel = marqueeBoxes.length > 0 && (
    <section
      aria-labelledby="pro-popular-jobs-heading"
      className="min-w-0 space-y-3 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="pro-popular-jobs-heading"
            className="text-lg font-semibold text-[var(--text)]"
          >
            Popular jobs
          </h2>
          <p className="text-[13px] text-[var(--text-muted)]">
            Hover to pause, use the arrows to browse, or click any card to show
            only jobs in that trade.
          </p>
        </div>
        {selectedCategoryId !== "all" && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSelectedCategoryId("all");
              setPage(1);
            }}
          >
            Show all jobs
          </Button>
        )}
      </div>

      <div
        className="relative"
        onMouseEnter={() => {
          isMarqueePausedRef.current = true;
        }}
        onMouseLeave={() => {
          isMarqueePausedRef.current = false;
        }}
        onFocusCapture={() => {
          isMarqueePausedRef.current = true;
        }}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            isMarqueePausedRef.current = false;
          }
        }}
      >
        <button
          type="button"
          aria-label="Scroll popular jobs left"
          onClick={() => handleManualSlide("left")}
          className="absolute left-2 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-[var(--shadow-popover)] transition-all duration-150 hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label="Scroll popular jobs right"
          onClick={() => handleManualSlide("right")}
          className="absolute right-2 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-[var(--shadow-popover)] transition-all duration-150 hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>

        <div
          ref={marqueeViewportRef}
          className="prolink-marquee prolink-marquee-scroll w-full max-w-full py-2"
        >
          <div className="flex w-max flex-row flex-nowrap items-stretch">
            {[0, 1].map((dupIndex) => (
              <div
                key={dupIndex}
                aria-hidden={dupIndex === 1 || undefined}
                className="flex shrink-0 flex-row flex-nowrap items-stretch gap-4 pr-4"
              >
                {marqueeBoxes.map((box) => {
                  const isSelected = selectedCategoryId === String(box.categoryId);
                  const theme = getTradeTheme(box.categoryName);
                  return (
                    <button
                      key={`${dupIndex}-${box.key}`}
                      type="button"
                      tabIndex={dupIndex === 1 ? -1 : 0}
                      aria-pressed={dupIndex === 0 ? isSelected : undefined}
                      onClick={() => handleSelectPopularBox(box.categoryId)}
                      className={`group flex h-[216px] w-[236px] shrink-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border bg-[var(--surface)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-popover)] ${
                        isSelected
                          ? "border-[var(--primary)] ring-2 ring-[var(--primary)]/25"
                          : "border-[var(--border)] hover:border-[var(--primary)]/50"
                      }`}
                    >
                      <div className="relative h-[116px] w-full shrink-0 overflow-hidden bg-[var(--surface-muted)]">
                        <Image
                          src={box.imageSrc}
                          alt={box.title}
                          fill
                          unoptimized
                          sizes="236px"
                          className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
                        />
                      </div>

                      <div className="flex min-h-0 flex-1 flex-col justify-between gap-1 p-3.5">
                        <span
                          className={`inline-flex w-fit max-w-full truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${theme.badgeBg} ${theme.badgeText} ${theme.pillBorder}`}
                        >
                          {box.categoryName}
                        </span>
                        <p className="line-clamp-1 text-sm font-semibold text-[var(--text)]">
                          {box.title}
                        </p>
                        <p className="truncate text-xs tabular-nums text-[var(--text-muted)]">
                          {box.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );

  if (viewMode === "map") {
    return (
      <div className="space-y-6">
        {popularJobsCarousel}
        <div className="space-y-4">
          <Card>{toolbar}</Card>

          <Card className="space-y-4">
            <CardHeader
              title={
                selectedCategoryName
                  ? `${selectedCategoryName} job locations`
                  : "Approximate job locations"
              }
              description={`Showing ${mapMarkers.length} of ${pageItems.length} jobs on this page`}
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
                itemLabel="jobs"
                className="px-0 pb-0"
              />
            )}
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {popularJobsCarousel}

      <section aria-labelledby="pro-recent-jobs-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="pro-recent-jobs-heading"
              className="text-lg font-semibold text-[var(--text)]"
            >
              {selectedCategoryName
                ? `${selectedCategoryName} jobs`
                : "Recent jobs"}
            </h2>
            <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2.5 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              {filteredJobs.length}
            </span>
          </div>
          <p className="text-[13px] text-[var(--text-muted)]">
            Filter by price, nearest distance, area, or urgency — click any card
            to open the job.
          </p>
        </div>

        <Card>{toolbar}</Card>

        {pageItems.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Compass className="h-6 w-6" />}
              title="No matching opportunities"
              description={
                showAllMatches
                  ? "No open customer jobs match your current filters right now."
                  : "Enable 'Show all categories and areas' to view open requests across all of Lahore."
              }
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {hasActiveFilters && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={resetFilters}
                    >
                      Clear filters
                    </Button>
                  )}
                  {!showAllMatches && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowAllMatches(true)}
                    >
                      Show all categories and areas
                    </Button>
                  )}
                </div>
              }
            />
          </Card>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {pageItems.map((job) => (
                <OpportunityJobCard
                  key={job.id}
                  job={job}
                  travelMinutes={travelHints[job.id]}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <Card padding="none">
                <Pagination
                  page={safePage}
                  pageSize={PAGE_SIZE}
                  totalCount={filteredJobs.length}
                  onPageChange={setPage}
                  itemLabel="jobs"
                />
              </Card>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
