"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  SlidersHorizontal,
  Users,
  X,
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
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox, Select } from "@/components/ui/form-controls";
import { SegmentedControl } from "@/components/ui/tabs";
import { useProgressiveList } from "@/components/ui/use-progressive-list";
import { useLanguage } from "@/lib/i18n/LanguageContext";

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
  | "urgent"
  | "nearest"
  | "price_high"
  | "price_low"
  | "fewest_offers";

type PostedWithinFilter = "all" | "24h" | "3d" | "7d";
type CompetitionFilter = "all" | "no_offers" | "low";
type BudgetFilter = "all" | "under_5k" | "5k_20k" | "over_20k" | "open_budget";

const POSTED_WINDOW_MS: Record<Exclude<PostedWithinFilter, "all">, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "3d": 3 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

function filterOpportunitiesList(
  jobs: OpportunityJobRow[],
  filters: {
    showAllMatches: boolean;
    myCategorySet: Set<number>;
    myAreaSet: Set<number>;
    selectedCategoryId: string;
    selectedAreaId: string;
    urgencyFilter: "all" | "urgent" | "normal";
    budgetFilter: BudgetFilter;
    postedWithin: PostedWithinFilter;
    competitionFilter: CompetitionFilter;
    hideQuoted: boolean;
    withPhotosOnly: boolean;
    directOnly: boolean;
    keyword: string;
    nowMs: number;
  }
): OpportunityJobRow[] {
  const cleanQuery = filters.keyword.trim().toLowerCase();
  const windowMs =
    filters.postedWithin !== "all"
      ? POSTED_WINDOW_MS[filters.postedWithin]
      : 0;

  return jobs.filter((job) => {
    if (filters.directOnly && !job.is_direct_request) {
      return false;
    }

    if (!filters.showAllMatches && !job.is_direct_request) {
      if (
        filters.myCategorySet.size > 0 &&
        !filters.myCategorySet.has(job.category_id)
      ) {
        return false;
      }
      if (
        filters.myAreaSet.size > 0 &&
        !filters.myAreaSet.has(job.area_id)
      ) {
        return false;
      }
    }

    if (
      filters.selectedCategoryId !== "all" &&
      job.category_id !== Number(filters.selectedCategoryId)
    ) {
      return false;
    }

    if (
      filters.selectedAreaId !== "all" &&
      job.area_id !== Number(filters.selectedAreaId)
    ) {
      return false;
    }

    if (
      filters.urgencyFilter !== "all" &&
      job.urgency !== filters.urgencyFilter
    ) {
      return false;
    }

    if (filters.hideQuoted && job.my_offer !== null) {
      return false;
    }

    if (filters.withPhotosOnly && (job.images?.length ?? 0) === 0) {
      return false;
    }

    if (
      filters.competitionFilter === "no_offers" &&
      job.active_offer_count !== 0
    ) {
      return false;
    }

    if (filters.competitionFilter === "low" && job.active_offer_count > 3) {
      return false;
    }

    if (filters.postedWithin !== "all" && filters.nowMs > 0) {
      const createdMs = Date.parse(job.created_at);
      if (!Number.isNaN(createdMs) && filters.nowMs - createdMs > windowMs) {
        return false;
      }
    }

    if (filters.budgetFilter !== "all") {
      const refBudget = job.budget_max ?? job.budget_min;
      if (filters.budgetFilter === "open_budget") {
        if (refBudget !== null) return false;
      } else if (refBudget === null) {
        return false;
      } else if (filters.budgetFilter === "under_5k" && refBudget >= 5000) {
        return false;
      } else if (
        filters.budgetFilter === "5k_20k" &&
        (refBudget < 5000 || refBudget > 20000)
      ) {
        return false;
      } else if (filters.budgetFilter === "over_20k" && refBudget <= 20000) {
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
}

const OpportunityJobCard = memo(function OpportunityJobCard({
  job,
  travelMinutes,
  onPrefetch,
}: {
  job: OpportunityJobRow;
  travelMinutes?: number;
  onPrefetch?: (href: string) => void;
}) {
  const theme = getTradeTheme(job.category_name);
  const coverSrc = getJobCardImage(job.category_name);
  const attachedPhotos = job.images ?? [];
  const customPhotoUrl =
    attachedPhotos.length > 0 && attachedPhotos[0]?.url
      ? attachedPhotos[0].url
      : null;
  const budgetText = formatBudgetRange(job.budget_min, job.budget_max);
  const detailHref = `/pro/opportunities/${job.id}`;

  return (
    <Link
      href={detailHref}
      prefetch={false}
      onMouseEnter={() => onPrefetch?.(detailHref)}
      onFocus={() => onPrefetch?.(detailHref)}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-[var(--shadow-popover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      {/* Top image matching Find Professionals showcase cards */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-muted)]">
        {customPhotoUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={customPhotoUrl}
            alt={job.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <Image
            src={coverSrc}
            alt={job.title}
            fill
            quality={72}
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
});

export function OpportunitiesClient({
  initialJobs,
  categories,
  areas,
  myCategoryIds,
  myAreaIds,
}: OpportunitiesClientProps) {
  const router = useRouter();
  const { t, pick, translateCategory } = useLanguage();
  const [showAllMatches, setShowAllMatches] = useState(true);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [urgencyFilter, setUrgencyFilter] = useState<
    "all" | "urgent" | "normal"
  >("all");
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>("all");
  const [postedWithin, setPostedWithin] = useState<PostedWithinFilter>("all");
  const [competitionFilter, setCompetitionFilter] =
    useState<CompetitionFilter>("all");
  const [sortBy, setSortBy] = useState<JobSortBy>("newest");
  const [keyword, setKeyword] = useState("");
  const [hideQuoted, setHideQuoted] = useState(false);
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [directOnly, setDirectOnly] = useState(false);
  const [filterNowMs, setFilterNowMs] = useState<number>(0);
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [travelHints, setTravelHints] = useState<Record<string, number>>({});
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  // Draft states inside the Filters modal
  const [draftShowAllMatches, setDraftShowAllMatches] = useState(true);
  const [draftCategoryId, setDraftCategoryId] = useState<string>("all");
  const [draftAreaId, setDraftAreaId] = useState<string>("all");
  const [draftUrgency, setDraftUrgency] = useState<"all" | "urgent" | "normal">(
    "all"
  );
  const [draftBudget, setDraftBudget] = useState<BudgetFilter>("all");
  const [draftPostedWithin, setDraftPostedWithin] =
    useState<PostedWithinFilter>("all");
  const [draftCompetition, setDraftCompetition] =
    useState<CompetitionFilter>("all");
  const [draftSortBy, setDraftSortBy] = useState<JobSortBy>("newest");
  const [draftHideQuoted, setDraftHideQuoted] = useState(false);
  const [draftWithPhotosOnly, setDraftWithPhotosOnly] = useState(false);
  const [draftDirectOnly, setDraftDirectOnly] = useState(false);

  const marqueeViewportRef = useRef<HTMLDivElement>(null);
  const marqueeTrackRef = useRef<HTMLDivElement>(null);
  const isMarqueePausedRef = useRef(false);
  const marqueeOffsetRef = useRef(0);
  const marqueeManualDeltaRef = useRef(0);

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

  const orderedAreas = useMemo(() => {
    const mine: AreaOption[] = [];
    const others: AreaOption[] = [];
    for (const a of areas) {
      if (myAreaSet.has(a.id)) {
        mine.push(a);
      } else {
        others.push(a);
      }
    }
    return [...mine, ...others];
  }, [areas, myAreaSet]);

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

    const base = orderedCategories.map((cat) => {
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

    if (base.length === 0) return [];
    const expanded: typeof base = [];
    let round = 0;
    while (expanded.length < 6) {
      for (const box of base) {
        expanded.push({
          ...box,
          key: round === 0 ? box.key : `${box.key}-r${round}`,
        });
      }
      round += 1;
    }
    return expanded;
  }, [initialJobs, orderedCategories]);

  // Continuous smooth GPU-accelerated right-to-left sliding carousel
  // Caches halfWidth via ResizeObserver and pauses rAF when offscreen or tab-hidden.
  useEffect(() => {
    if (marqueeBoxes.length === 0) return;

    const track = marqueeTrackRef.current;
    const viewport = marqueeViewportRef.current;
    if (!track) return;

    let frameId = 0;
    let running = false;
    let inView = true;
    let halfWidth = track.scrollWidth / 2;
    let lastTime = performance.now();
    const SPEED_PX_PER_SEC = 38;

    const tick = (now: number) => {
      const deltaSec = Math.min(Math.max(0, now - lastTime), 100) / 1000;
      lastTime = now;

      if (halfWidth > 0) {
        if (Math.abs(marqueeManualDeltaRef.current) > 0.5) {
          const step =
            marqueeManualDeltaRef.current * Math.min(1, deltaSec * 12);
          marqueeOffsetRef.current += step;
          marqueeManualDeltaRef.current -= step;
        } else {
          marqueeManualDeltaRef.current = 0;
          if (!isMarqueePausedRef.current) {
            marqueeOffsetRef.current += SPEED_PX_PER_SEC * deltaSec;
          }
        }

        marqueeOffsetRef.current =
          ((marqueeOffsetRef.current % halfWidth) + halfWidth) % halfWidth;
        track.style.transform = `translate3d(${-marqueeOffsetRef.current.toFixed(2)}px, 0, 0)`;
      }

      if (running) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    const startLoop = () => {
      if (running || !inView || document.visibilityState !== "visible") return;
      running = true;
      lastTime = performance.now();
      frameId = window.requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(frameId);
    };

    const resizeObs =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            halfWidth = track.scrollWidth / 2;
          })
        : null;
    resizeObs?.observe(track);

    const io =
      viewport && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              if (inView) startLoop();
              else stopLoop();
            },
            { threshold: 0.01 }
          )
        : null;
    if (io && viewport) io.observe(viewport);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") startLoop();
      else stopLoop();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    startLoop();
    return () => {
      stopLoop();
      resizeObs?.disconnect();
      io?.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [marqueeBoxes.length]);

  function handleManualSlide(direction: "left" | "right") {
    const el = marqueeViewportRef.current;
    const step = el && el.clientWidth >= 768 ? 512 : 256;
    marqueeManualDeltaRef.current += direction === "right" ? step : -step;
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

  const activeTravelHints = sortBy === "nearest" ? travelHints : null;

  const filteredJobs = useMemo(() => {
    const matches = filterOpportunitiesList(initialJobs, {
      showAllMatches,
      myCategorySet,
      myAreaSet,
      selectedCategoryId,
      selectedAreaId,
      urgencyFilter,
      budgetFilter,
      postedWithin,
      competitionFilter,
      hideQuoted,
      withPhotosOnly,
      directOnly,
      keyword,
      nowMs: filterNowMs,
    });

    if (sortBy === "urgent") {
      return sortOpportunities(matches);
    }

    const list = [...matches];
    if (sortBy === "nearest") {
      return list.sort((a, b) => {
        const ta =
          activeTravelHints && typeof activeTravelHints[a.id] === "number"
            ? activeTravelHints[a.id]
            : myAreaSet.has(a.area_id)
              ? 15
              : 9999;
        const tb =
          activeTravelHints && typeof activeTravelHints[b.id] === "number"
            ? activeTravelHints[b.id]
            : myAreaSet.has(b.area_id)
              ? 15
              : 9999;
        if (ta !== tb) return ta - tb;
        return b.created_at.localeCompare(a.created_at);
      });
    }

    if (sortBy === "price_high") {
      return list.sort((a, b) => {
        const pa = a.budget_max ?? a.budget_min ?? -1;
        const pb = b.budget_max ?? b.budget_min ?? -1;
        if (pb !== pa) return pb - pa;
        return b.created_at.localeCompare(a.created_at);
      });
    }

    if (sortBy === "price_low") {
      return list.sort((a, b) => {
        const pa = a.budget_min ?? a.budget_max ?? Number.MAX_SAFE_INTEGER;
        const pb = b.budget_min ?? b.budget_max ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return b.created_at.localeCompare(a.created_at);
      });
    }

    if (sortBy === "fewest_offers") {
      return list.sort((a, b) => {
        if (a.active_offer_count !== b.active_offer_count) {
          return a.active_offer_count - b.active_offer_count;
        }
        return b.created_at.localeCompare(a.created_at);
      });
    }

    // Default: newest recent jobs first
    return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [
    initialJobs,
    showAllMatches,
    myCategorySet,
    myAreaSet,
    selectedCategoryId,
    selectedAreaId,
    urgencyFilter,
    budgetFilter,
    postedWithin,
    competitionFilter,
    hideQuoted,
    withPhotosOnly,
    directOnly,
    keyword,
    filterNowMs,
    sortBy,
    activeTravelHints,
  ]);

  const draftMatchCount = useMemo(() => {
    if (!filterModalOpen) return 0;
    return filterOpportunitiesList(initialJobs, {
      showAllMatches: draftShowAllMatches,
      myCategorySet,
      myAreaSet,
      selectedCategoryId: draftCategoryId,
      selectedAreaId: draftAreaId,
      urgencyFilter: draftUrgency,
      budgetFilter: draftBudget,
      postedWithin: draftPostedWithin,
      competitionFilter: draftCompetition,
      hideQuoted: draftHideQuoted,
      withPhotosOnly: draftWithPhotosOnly,
      directOnly: draftDirectOnly,
      keyword,
      nowMs: filterNowMs,
    }).length;
  }, [
    filterModalOpen,
    initialJobs,
    draftShowAllMatches,
    myCategorySet,
    myAreaSet,
    draftCategoryId,
    draftAreaId,
    draftUrgency,
    draftBudget,
    draftPostedWithin,
    draftCompetition,
    draftHideQuoted,
    draftWithPhotosOnly,
    draftDirectOnly,
    keyword,
    filterNowMs,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () =>
      filteredJobs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredJobs, safePage]
  );
  const {
    visibleItems: visibleOpportunities,
    hasMore: hasMoreOpportunities,
    sentinelRef: oppSentinelRef,
  } = useProgressiveList(pageItems, {
    initialCount: 12,
    batchSize: 12,
    resetKey: `${safePage}:${filteredJobs.length}`,
  });

  const prefetchedRef = useRef<Set<string>>(new Set());
  const handlePrefetch = useCallback(
    (href: string) => {
      if (prefetchedRef.current.has(href)) return;
      const saveData = Boolean(
        (navigator as Navigator & { connection?: { saveData?: boolean } })
          .connection?.saveData
      );
      if (saveData) return;
      prefetchedRef.current.add(href);
      router.prefetch(href);
    },
    [router]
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

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (!showAllMatches) count += 1;
    if (selectedCategoryId !== "all") count += 1;
    if (selectedAreaId !== "all") count += 1;
    if (urgencyFilter !== "all") count += 1;
    if (budgetFilter !== "all") count += 1;
    if (postedWithin !== "all") count += 1;
    if (competitionFilter !== "all") count += 1;
    if (sortBy !== "newest") count += 1;
    if (hideQuoted) count += 1;
    if (withPhotosOnly) count += 1;
    if (directOnly) count += 1;
    return count;
  }, [
    showAllMatches,
    selectedCategoryId,
    selectedAreaId,
    urgencyFilter,
    budgetFilter,
    postedWithin,
    competitionFilter,
    sortBy,
    hideQuoted,
    withPhotosOnly,
    directOnly,
  ]);

  const hasActiveFilters = activeFilterCount > 0 || keyword.trim().length > 0;

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];

    if (!showAllMatches) {
      chips.push({
        key: "scope",
        label: pick("Only my skills & areas", "صرف میری مہارتیں اور علاقے"),
        onRemove: () => {
          setShowAllMatches(true);
          setPage(1);
        },
      });
    }

    if (selectedCategoryId !== "all") {
      const catName =
        categories.find((c) => String(c.id) === selectedCategoryId)?.name ??
        selectedCategoryId;
      chips.push({
        key: "category",
        label: translateCategory(catName),
        onRemove: () => {
          setSelectedCategoryId("all");
          setPage(1);
        },
      });
    }

    if (selectedAreaId !== "all") {
      const areaName =
        areas.find((a) => String(a.id) === selectedAreaId)?.name ??
        selectedAreaId;
      chips.push({
        key: "area",
        label: areaName,
        onRemove: () => {
          setSelectedAreaId("all");
          setPage(1);
        },
      });
    }

    if (urgencyFilter !== "all") {
      chips.push({
        key: "urgency",
        label:
          urgencyFilter === "urgent"
            ? pick("Urgent only", "صرف فوری")
            : pick("Standard only", "صرف عام"),
        onRemove: () => {
          setUrgencyFilter("all");
          setPage(1);
        },
      });
    }

    if (budgetFilter !== "all") {
      const budgetLabels: Record<Exclude<BudgetFilter, "all">, string> = {
        under_5k: pick("Under PKR 5,000", "5,000 روپے سے کم"),
        "5k_20k": pick("PKR 5,000 – 20,000", "5,000 – 20,000 روپے"),
        over_20k: pick("Above PKR 20,000", "20,000 روپے سے زیادہ"),
        open_budget: pick("Open budget", "کھلا بجٹ"),
      };
      chips.push({
        key: "budget",
        label: budgetLabels[budgetFilter],
        onRemove: () => {
          setBudgetFilter("all");
          setPage(1);
        },
      });
    }

    if (postedWithin !== "all") {
      const postedLabels: Record<Exclude<PostedWithinFilter, "all">, string> = {
        "24h": pick("Last 24 hours", "گزشتہ 24 گھنٹے"),
        "3d": pick("Last 3 days", "گزشتہ 3 دن"),
        "7d": pick("Last 7 days", "گزشتہ 7 دن"),
      };
      chips.push({
        key: "posted",
        label: postedLabels[postedWithin],
        onRemove: () => {
          setPostedWithin("all");
          setPage(1);
        },
      });
    }

    if (competitionFilter !== "all") {
      chips.push({
        key: "competition",
        label:
          competitionFilter === "no_offers"
            ? pick("No offers yet", "کوئی پیشکش نہیں")
            : pick("Low competition (≤ 3)", "کم مقابلہ (≤ 3)"),
        onRemove: () => {
          setCompetitionFilter("all");
          setPage(1);
        },
      });
    }

    if (sortBy !== "newest") {
      const sortLabels: Record<Exclude<JobSortBy, "newest">, string> = {
        urgent: pick("Urgent first", "فوری پہلے"),
        nearest: pick("Nearest first", "قریب ترین پہلے"),
        price_high: pick("Highest budget", "زیادہ بجٹ"),
        price_low: pick("Lowest budget", "کم بجٹ"),
        fewest_offers: pick("Fewest offers first", "کم پیشکشیں پہلے"),
      };
      chips.push({
        key: "sort",
        label: `${pick("Sort", "ترتیب")}: ${sortLabels[sortBy]}`,
        onRemove: () => {
          setSortBy("newest");
          setPage(1);
        },
      });
    }

    if (hideQuoted) {
      chips.push({
        key: "hideQuoted",
        label: pick("Hide quoted jobs", "کوٹ کیے گئے کام چھپائیں"),
        onRemove: () => {
          setHideQuoted(false);
          setPage(1);
        },
      });
    }

    if (withPhotosOnly) {
      chips.push({
        key: "withPhotos",
        label: pick("With photos only", "صرف تصاویر والے"),
        onRemove: () => {
          setWithPhotosOnly(false);
          setPage(1);
        },
      });
    }

    if (directOnly) {
      chips.push({
        key: "direct",
        label: pick("Direct requests only", "صرف براہِ راست درخواستیں"),
        onRemove: () => {
          setDirectOnly(false);
          setPage(1);
        },
      });
    }

    return chips;
  }, [
    showAllMatches,
    selectedCategoryId,
    categories,
    selectedAreaId,
    areas,
    urgencyFilter,
    budgetFilter,
    postedWithin,
    competitionFilter,
    sortBy,
    hideQuoted,
    withPhotosOnly,
    directOnly,
    pick,
    translateCategory,
  ]);

  function openFiltersModal() {
    setFilterNowMs(Date.now());
    setDraftShowAllMatches(showAllMatches);
    setDraftCategoryId(selectedCategoryId);
    setDraftAreaId(selectedAreaId);
    setDraftUrgency(urgencyFilter);
    setDraftBudget(budgetFilter);
    setDraftPostedWithin(postedWithin);
    setDraftCompetition(competitionFilter);
    setDraftSortBy(sortBy);
    setDraftHideQuoted(hideQuoted);
    setDraftWithPhotosOnly(withPhotosOnly);
    setDraftDirectOnly(directOnly);
    setFilterModalOpen(true);
  }

  function applyModalFilters(e: React.FormEvent) {
    e.preventDefault();
    setFilterNowMs(Date.now());
    setShowAllMatches(draftShowAllMatches);
    setSelectedCategoryId(draftCategoryId);
    setSelectedAreaId(draftAreaId);
    setUrgencyFilter(draftUrgency);
    setBudgetFilter(draftBudget);
    setPostedWithin(draftPostedWithin);
    setCompetitionFilter(draftCompetition);
    setSortBy(draftSortBy);
    setHideQuoted(draftHideQuoted);
    setWithPhotosOnly(draftWithPhotosOnly);
    setDirectOnly(draftDirectOnly);
    setPage(1);
    setFilterModalOpen(false);
  }

  function clearModalFilters() {
    setShowAllMatches(true);
    setSelectedCategoryId("all");
    setSelectedAreaId("all");
    setUrgencyFilter("all");
    setBudgetFilter("all");
    setPostedWithin("all");
    setCompetitionFilter("all");
    setSortBy("newest");
    setHideQuoted(false);
    setWithPhotosOnly(false);
    setDirectOnly(false);
    setDraftShowAllMatches(true);
    setDraftCategoryId("all");
    setDraftAreaId("all");
    setDraftUrgency("all");
    setDraftBudget("all");
    setDraftPostedWithin("all");
    setDraftCompetition("all");
    setDraftSortBy("newest");
    setDraftHideQuoted(false);
    setDraftWithPhotosOnly(false);
    setDraftDirectOnly(false);
    setPage(1);
    setFilterModalOpen(false);
  }

  function resetFilters() {
    setShowAllMatches(true);
    setSelectedCategoryId("all");
    setSelectedAreaId("all");
    setUrgencyFilter("all");
    setBudgetFilter("all");
    setPostedWithin("all");
    setCompetitionFilter("all");
    setSortBy("newest");
    setKeyword("");
    setHideQuoted(false);
    setWithPhotosOnly(false);
    setDirectOnly(false);
    setDraftShowAllMatches(true);
    setDraftCategoryId("all");
    setDraftAreaId("all");
    setDraftUrgency("all");
    setDraftBudget("all");
    setDraftPostedWithin("all");
    setDraftCompetition("all");
    setDraftSortBy("newest");
    setDraftHideQuoted(false);
    setDraftWithPhotosOnly(false);
    setDraftDirectOnly(false);
    setPage(1);
    setFilterModalOpen(false);
  }

  const searchAndFilterBar = (
    <section
      aria-label="Search and filter opportunities"
      className="space-y-3 border-b border-[var(--border)] pb-6"
    >
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <label htmlFor="opp-search" className="sr-only">
            Search open jobs
          </label>
          <input
            id="opp-search"
            type="search"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
            placeholder="Search jobs by title, trade, area, or keyword..."
            className="h-12 w-full rounded-full border border-[var(--border-strong)] bg-[var(--surface)] ps-11 pe-11 text-sm text-[var(--text)] placeholder:text-[var(--text-placeholder)] transition-all duration-150 focus:border-[var(--brand)] focus:outline-none focus:ring-4 focus:ring-[var(--brand)]/15"
          />
          {keyword.trim().length > 0 && (
            <button
              type="button"
              onClick={() => {
                setKeyword("");
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute end-3.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 md:shrink-0 md:flex-nowrap">
          <button
            type="button"
            onClick={openFiltersModal}
            className={`group inline-flex h-12 flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--secondary)] md:flex-initial ${
              activeFilterCount > 0
                ? "border-[var(--secondary)] bg-[var(--secondary-soft)] text-[var(--secondary-ink)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--secondary)] hover:bg-[var(--secondary-soft)] hover:text-[var(--secondary-ink)]"
            }`}
          >
            <SlidersHorizontal
              className={`h-4 w-4 transition-colors duration-150 ${
                activeFilterCount > 0
                  ? "text-[var(--secondary)]"
                  : "text-[var(--text-muted)] group-hover:text-[var(--secondary)]"
              }`}
              aria-hidden="true"
            />
            <span>{t("common.filters")}</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--secondary)] px-1.5 text-xs font-semibold tabular-nums text-[var(--ink)]">
                {activeFilterCount}
              </span>
            )}
          </button>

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
      </div>

      {hasActiveFilters && (
        <div className="space-y-2.5 px-1">
          {activeFilterCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeFilterChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] py-1 ps-3 pe-1.5 text-xs font-medium text-[var(--brand)]"
                >
                  <span className="tabular-nums">{chip.label}</span>
                  <button
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`${pick("Remove filter", "فلٹر ہٹائیں")}: ${chip.label}`}
                    className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--brand)] transition-colors hover:bg-[var(--brand)]/15 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--brand)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-muted)]">
            <span className="tabular-nums">
              {pick("Showing", "دکھایا جا رہا ہے")}{" "}
              <strong className="text-[var(--text)]">{filteredJobs.length}</strong>{" "}
              {filteredJobs.length === 1
                ? pick("job", "کام")
                : pick("jobs", "کام")}
              {selectedCategoryName
                ? ` ${pick("in", "میں")} ${translateCategory(selectedCategoryName)}`
                : ""}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="font-medium text-[var(--primary)] hover:underline"
            >
              {pick("Clear all filters", "تمام فلٹرز صاف کریں")}
            </button>
          </div>
        </div>
      )}
    </section>
  );

  const filterDialog = (
    <Dialog
      open={filterModalOpen}
      onClose={() => setFilterModalOpen(false)}
      title={pick("Filter opportunities", "مواقع فلٹر کریں")}
      description={pick(
        "Narrow open customer jobs by trade, area, urgency, budget, timing, competition, and sorting.",
        "شعبہ، علاقہ، فوری نوعیت، بجٹ، وقت، مقابلے اور ترتیب کے مطابق کھلے کام فلٹر کریں۔"
      )}
      maxWidth="lg"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={clearModalFilters}>
            {t("common.clearFilters")}
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setFilterModalOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" form="opp-filters-form">
              <span className="tabular-nums">
                {pick("Apply filters", "فلٹرز لاگو کریں")} ({draftMatchCount})
              </span>
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="opp-filters-form"
        onSubmit={applyModalFilters}
        className="space-y-4"
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-category"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Trade category", "شعبہ")}
            </label>
            <Select
              id="opp-modal-category"
              value={draftCategoryId}
              onChange={(e) => setDraftCategoryId(e.target.value)}
            >
              <option value="all">{pick("All categories", "تمام شعبے")}</option>
              {orderedCategories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {myCategorySet.has(cat.id)
                    ? `${translateCategory(cat.name)} (${pick("Your skill", "آپ کی مہارت")})`
                    : translateCategory(cat.name)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-area"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Service area", "سروس علاقہ")}
            </label>
            <Select
              id="opp-modal-area"
              value={draftAreaId}
              onChange={(e) => setDraftAreaId(e.target.value)}
            >
              <option value="all">{pick("All Lahore areas", "لاہور کے تمام علاقے")}</option>
              {orderedAreas.map((area) => (
                <option key={area.id} value={String(area.id)}>
                  {myAreaSet.has(area.id)
                    ? `${area.name} (${pick("Your area", "آپ کا علاقہ")})`
                    : area.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-urgency"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Urgency", "فوری نوعیت")}
            </label>
            <Select
              id="opp-modal-urgency"
              value={draftUrgency}
              onChange={(e) =>
                setDraftUrgency(e.target.value as "all" | "urgent" | "normal")
              }
            >
              <option value="all">{pick("All urgencies", "تمام ترجیحات")}</option>
              <option value="urgent">{pick("Urgent only", "صرف فوری")}</option>
              <option value="normal">{pick("Standard only", "صرف عام")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-budget"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Customer budget", "صارف کا بجٹ")}
            </label>
            <Select
              id="opp-modal-budget"
              value={draftBudget}
              onChange={(e) => setDraftBudget(e.target.value as BudgetFilter)}
            >
              <option value="all">{pick("Any budget", "کوئی بھی بجٹ")}</option>
              <option value="under_5k">{pick("Under PKR 5,000", "5,000 روپے سے کم")}</option>
              <option value="5k_20k">{pick("PKR 5,000 – 20,000", "5,000 – 20,000 روپے")}</option>
              <option value="over_20k">{pick("Above PKR 20,000", "20,000 روپے سے زیادہ")}</option>
              <option value="open_budget">{pick("Open budget", "کھلا بجٹ")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-posted"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Posted within", "پوسٹ ہونے کا وقت")}
            </label>
            <Select
              id="opp-modal-posted"
              value={draftPostedWithin}
              onChange={(e) => {
                setFilterNowMs(Date.now());
                setDraftPostedWithin(e.target.value as PostedWithinFilter);
              }}
            >
              <option value="all">{pick("Any time", "کسی بھی وقت")}</option>
              <option value="24h">{pick("Last 24 hours", "گزشتہ 24 گھنٹے")}</option>
              <option value="3d">{pick("Last 3 days", "گزشتہ 3 دن")}</option>
              <option value="7d">{pick("Last 7 days", "گزشتہ 7 دن")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="opp-modal-competition"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {pick("Offer competition", "پیشکشوں کی تعداد")}
            </label>
            <Select
              id="opp-modal-competition"
              value={draftCompetition}
              onChange={(e) =>
                setDraftCompetition(e.target.value as CompetitionFilter)
              }
            >
              <option value="all">{pick("Any offers", "کوئی بھی پیشکش")}</option>
              <option value="no_offers">{pick("No offers yet (0)", "ابھی کوئی پیشکش نہیں (0)")}</option>
              <option value="low">{pick("Low competition (≤ 3 offers)", "کم مقابلہ (≤ 3 پیشکشیں)")}</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="opp-modal-sort"
            className="block text-sm font-medium text-[var(--text)]"
          >
            {pick("Sort by", "ترتیب")}
          </label>
          <Select
            id="opp-modal-sort"
            value={draftSortBy}
            onChange={(e) => setDraftSortBy(e.target.value as JobSortBy)}
          >
            <option value="newest">{pick("Recent first", "تازہ ترین پہلے")}</option>
            <option value="urgent">{pick("Urgent first", "فوری پہلے")}</option>
            <option value="nearest">{pick("Nearest first", "قریب ترین پہلے")}</option>
            <option value="price_high">{pick("Highest budget", "زیادہ بجٹ")}</option>
            <option value="price_low">{pick("Lowest budget", "کم بجٹ")}</option>
            <option value="fewest_offers">{pick("Fewest offers first", "کم پیشکشیں پہلے")}</option>
          </Select>
        </div>

        <div className="grid gap-1 pt-1 sm:grid-cols-2">
          {(myCategoryIds.length > 0 || myAreaIds.length > 0) && (
            <Checkbox
              label={pick("Only my skills & areas", "صرف میری مہارتیں اور علاقے")}
              checked={!draftShowAllMatches}
              onChange={(checked) => setDraftShowAllMatches(!checked)}
            />
          )}
          <Checkbox
            label={pick("Hide jobs I already quoted", "کوٹ کیے گئے کام چھپائیں")}
            checked={draftHideQuoted}
            onChange={setDraftHideQuoted}
          />
          <Checkbox
            label={pick("With photos only", "صرف تصاویر والے")}
            checked={draftWithPhotosOnly}
            onChange={setDraftWithPhotosOnly}
          />
          {(directRequestCount > 0 || draftDirectOnly) && (
            <Checkbox
              label={pick(
                `Direct requests only (${directRequestCount})`,
                `صرف براہِ راست درخواستیں (${directRequestCount})`
              )}
              checked={draftDirectOnly}
              onChange={setDraftDirectOnly}
            />
          )}
        </div>
      </form>
    </Dialog>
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
        onFocusCapture={(e) => {
          if (
            e.target instanceof HTMLElement &&
            e.target.matches(":focus-visible")
          ) {
            isMarqueePausedRef.current = true;
          }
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
          dir="ltr"
          className="prolink-marquee w-full max-w-full overflow-hidden py-2"
        >
          <div
            ref={marqueeTrackRef}
            className="flex w-max flex-row flex-nowrap items-stretch will-change-transform"
          >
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
                          quality={72}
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
        {searchAndFilterBar}
        {popularJobsCarousel}
        <div className="space-y-4">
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
        {filterDialog}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {searchAndFilterBar}
      {popularJobsCarousel}

      <section aria-labelledby="pro-recent-jobs-heading" className="space-y-4">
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
            <div className="grid gap-5 sm:auto-rows-fr sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleOpportunities.map((job) => (
                <OpportunityJobCard
                  key={job.id}
                  job={job}
                  travelMinutes={travelHints[job.id]}
                  onPrefetch={handlePrefetch}
                />
              ))}
            </div>
            {hasMoreOpportunities && (
              <div ref={oppSentinelRef} aria-hidden="true" className="h-1 w-full" />
            )}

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

      {filterDialog}
    </div>
  );
}
