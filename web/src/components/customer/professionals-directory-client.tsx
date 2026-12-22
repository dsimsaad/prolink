"use client";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
  Zap,
} from "lucide-react";
import { formatPkr } from "@/lib/customer/format";
import {
  getDefaultProfessionalImage,
  getJobCardImage,
  getTradeTheme,
} from "@/lib/customer/marketplace-images";
import {
  buildProfessionalSearchIndex,
  rankIndexedProfessionals,
} from "@/lib/customer/professional-search";
import {
  resolveInitialFavorites,
  toggleFavoriteProfessional,
} from "@/lib/customer/favorites-client";
import type {
  AreaOption,
  CategoryOption,
  MarketplaceProfessional,
  PopularPublicJob,
  ProfessionalSortBy,
} from "@/lib/customer/types";
import { Button } from "@/components/ui/button";
import { useCustomerProfileGate } from "@/components/customer/use-customer-profile-gate";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox, Select } from "@/components/ui/form-controls";
import { LevelBadge } from "@/components/ui/level-badge";
import { RatingDisplay } from "@/components/ui/rating-display";
import { useToast } from "@/components/ui/toast";
import { useProgressiveList } from "@/components/ui/use-progressive-list";
import { useLanguage } from "@/lib/i18n/LanguageContext";

const PAGE_SIZE = 12;

type PriceRangeFilter =
  | "all"
  | "under_2k"
  | "2k_5k"
  | "5k_15k"
  | "over_15k";

interface PopularJobBoxItem {
  key: string;
  categoryId: number;
  categoryName: string;
  title: string;
  subtitle: string;
  proCount: number;
  imageSrc: string;
}

function matchesPriceRange(
  price: number | null,
  filter: PriceRangeFilter
): boolean {
  if (filter === "all") return true;
  if (price === null) return false;
  switch (filter) {
    case "under_2k":
      return price < 2000;
    case "2k_5k":
      return price >= 2000 && price <= 5000;
    case "5k_15k":
      return price > 5000 && price <= 15000;
    case "over_15k":
      return price > 15000;
  }
}

function filterProfessionalsList(
  professionals: MarketplaceProfessional[],
  filters: {
    categoryId: string;
    areaId: string;
    minRating: string;
    minExperience: string;
    minLevel: string;
    priceRange: PriceRangeFilter;
    availableOnly: boolean;
    verifiedOnly: boolean;
    favoritesOnly: boolean;
    savedAtMap: Record<string, string>;
    searchIdSet: Set<string> | null;
  }
): MarketplaceProfessional[] {
  const categoryIdNum =
    filters.categoryId !== "all" ? Number(filters.categoryId) : null;
  const areaIdNum = filters.areaId !== "all" ? Number(filters.areaId) : null;
  const minRatingVal = Number(filters.minRating);
  const minExpVal = Number(filters.minExperience);
  const minLevelVal = Number(filters.minLevel);

  return professionals.filter((pro) => {
    if (categoryIdNum !== null && !pro.category_ids.includes(categoryIdNum)) {
      return false;
    }

    if (areaIdNum !== null && !pro.area_ids.includes(areaIdNum)) {
      return false;
    }

    if (minRatingVal > 0 && (pro.avg_rating ?? 0) < minRatingVal) {
      return false;
    }

    if (minExpVal > 0 && pro.years_experience < minExpVal) {
      return false;
    }

    if (minLevelVal > 0 && pro.level < minLevelVal) {
      return false;
    }

    if (!matchesPriceRange(pro.starting_price, filters.priceRange)) {
      return false;
    }

    if (filters.availableOnly && pro.availability !== "available") {
      return false;
    }

    if (filters.verifiedOnly && !pro.verified) {
      return false;
    }

    if (
      filters.favoritesOnly &&
      (pro.is_self || !filters.savedAtMap[pro.profile_id])
    ) {
      return false;
    }

    if (filters.searchIdSet && !filters.searchIdSet.has(pro.profile_id)) {
      return false;
    }

    return true;
  });
}

function sortProfessionals(
  items: MarketplaceProfessional[],
  sortBy: ProfessionalSortBy,
  searchOrderMap?: Map<string, number>
): MarketplaceProfessional[] {
  const list = [...items];
  switch (sortBy) {
    case "rating":
      return list.sort((a, b) => {
        const ra = a.avg_rating ?? 0;
        const rb = b.avg_rating ?? 0;
        if (rb !== ra) return rb - ra;
        if (b.rating_count !== a.rating_count) return b.rating_count - a.rating_count;
        return b.popularity_score - a.popularity_score;
      });
    case "completed":
      return list.sort((a, b) => {
        if (b.completed_jobs_count !== a.completed_jobs_count) {
          return b.completed_jobs_count - a.completed_jobs_count;
        }
        const ra = a.avg_rating ?? 0;
        const rb = b.avg_rating ?? 0;
        if (rb !== ra) return rb - ra;
        return b.popularity_score - a.popularity_score;
      });
    case "experience":
      return list.sort((a, b) => {
        if (b.years_experience !== a.years_experience) {
          return b.years_experience - a.years_experience;
        }
        return b.popularity_score - a.popularity_score;
      });
    case "reviews":
      return list.sort((a, b) => {
        if (b.rating_count !== a.rating_count) {
          return b.rating_count - a.rating_count;
        }
        return (b.avg_rating ?? 0) - (a.avg_rating ?? 0);
      });
    case "price_low":
      return list.sort((a, b) => {
        const pa = a.starting_price ?? Number.MAX_SAFE_INTEGER;
        const pb = b.starting_price ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return b.popularity_score - a.popularity_score;
      });
    case "level":
      return list.sort((a, b) => {
        if (b.level !== a.level) return b.level - a.level;
        if (b.xp !== a.xp) return b.xp - a.xp;
        return b.popularity_score - a.popularity_score;
      });
    case "popular":
    default:
      if (searchOrderMap && searchOrderMap.size > 0) {
        return list.sort(
          (a, b) =>
            (searchOrderMap.get(a.profile_id) ?? 9999) -
            (searchOrderMap.get(b.profile_id) ?? 9999)
        );
      }
      return list.sort((a, b) => b.popularity_score - a.popularity_score);
  }
}

function availabilityPill(avail: MarketplaceProfessional["availability"]) {
  if (avail === "available") {
    return {
      label: "Available",
      classes: "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success-border)]",
      dot: "bg-[var(--success)]",
    };
  }
  if (avail === "busy") {
    return {
      label: "Busy",
      classes: "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--accent-border)]",
      dot: "bg-[var(--accent-ink)]",
    };
  }
  return {
    label: "Offline",
    classes: "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border)]",
    dot: "bg-[var(--muted)]",
  };
}

const ProfessionalShowcaseCard = memo(function ProfessionalShowcaseCard({
  pro,
  isFavorite,
  busyFavorite,
  onToggleFavorite,
  onPrefetch,
}: {
  pro: MarketplaceProfessional;
  isFavorite: boolean;
  busyFavorite: boolean;
  onToggleFavorite: (pro: MarketplaceProfessional) => void;
  onPrefetch?: (href: string) => void;
}) {
  const { t, pick, translateStatus, translateCategory } = useLanguage();
  const primaryCategory = pro.category_names[0] ?? "Home Service";
  const theme = getTradeTheme(primaryCategory);
  const avail = availabilityPill(pro.availability);
  const coverSrc =
    pro.avatar_url ||
    getDefaultProfessionalImage(pro.category_names, pro.profile_id);
  const detailHref = `/dashboard/professionals/${pro.profile_id}`;

  return (
    <Link
      href={detailHref}
      prefetch={false}
      onMouseEnter={() => onPrefetch?.(detailHref)}
      onFocus={() => onPrefetch?.(detailHref)}
      className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-[var(--shadow-popover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-muted)]">
        <Image
          src={coverSrc}
          alt={pro.full_name}
          fill
          unoptimized={coverSrc.startsWith("http")}
          quality={72}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
        />

        <span
          className={`absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${avail.classes}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${avail.dot}`} aria-hidden="true" />
          <span>{translateStatus(pro.availability)}</span>
        </span>

        {!pro.is_self && (
          <button
            type="button"
            disabled={busyFavorite}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleFavorite(pro);
            }}
            aria-pressed={isFavorite}
            aria-label={
              isFavorite
                ? t("favorites.action.removeAria", { name: pro.full_name })
                : t("favorites.action.saveAria", { name: pro.full_name })
            }
            title={
              isFavorite
                ? t("favorites.action.remove")
                : t("favorites.action.save")
            }
            className={`absolute end-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full shadow-xs transition-all duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50 ${
              isFavorite
                ? "bg-[var(--surface-white)]/95 text-[var(--danger)] ring-1 ring-[var(--danger-border)]"
                : "bg-[var(--surface-white)]/90 text-[var(--text-muted)] hover:bg-[var(--surface-white)] hover:text-[var(--danger)]"
            }`}
          >
            <Heart
              className={`h-4 w-4 ${
                isFavorite ? "fill-[var(--danger)] text-[var(--danger)]" : ""
              }`}
              aria-hidden="true"
            />
          </button>
        )}

        {pro.verified && (
          <span className="absolute bottom-3 start-3 inline-flex items-center gap-1 rounded-full bg-[var(--surface-white)]/95 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand)]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("common.verified")}</span>
          </span>
        )}

        <LevelBadge
          xp={pro.xp}
          level={pro.level}
          size="xs"
          className="absolute bottom-3 end-3 bg-[var(--surface-white)]/95 backdrop-blur-xs"
        />
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex max-w-[70%] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${theme.badgeBg} ${theme.badgeText} ${theme.pillBorder}`}
            >
              {translateCategory(primaryCategory)}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t("customer.pros.yearsExp", { years: pro.years_experience })}</span>
            </span>
          </div>

          <h3 className="truncate text-base font-semibold text-[var(--text)] group-hover:text-[var(--primary)]">
            {pro.full_name}
          </h3>

          <p className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-[var(--text-muted)]">
            {pro.bio ||
              `${translateCategory(primaryCategory)} · ${
                pro.area_names.slice(0, 2).join(", ") || t("common.city")
              }`}
          </p>

          {pro.area_names.length > 0 && (
            <p className="flex items-center gap-1 truncate text-xs text-[var(--text-muted)]">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden="true" />
              <span className="truncate">
                {pro.area_names.slice(0, 2).join(", ")}
                {pro.area_names.length > 2
                  ? ` +${pro.area_names.length - 2}`
                  : ""}
              </span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
          <RatingDisplay
            ratingCount={pro.rating_count}
            avgRating={pro.avg_rating}
          />

          {pro.starting_price !== null && pro.starting_price > 0 ? (
            <span className="text-xs font-semibold tabular-nums text-[var(--text)]">
              {pick("From", "شروع از")} {formatPkr(pro.starting_price)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)]">
              <span>{t("common.view")}</span>
              <ArrowUpRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});

export function ProfessionalsDirectoryClient({
  userId,
  professionals,
  categories,
  areas,
  popularJobs,
  initialSavedAtMap = {},
  favoritesDbReady = false,
}: {
  userId: string;
  professionals: MarketplaceProfessional[];
  categories: CategoryOption[];
  areas: AreaOption[];
  popularJobs: PopularPublicJob[];
  initialSavedAtMap?: Record<string, string>;
  favoritesDbReady?: boolean;
}) {
  const { navigateToPostJob } = useCustomerProfileGate();
  const { toast } = useToast();
  const { t, pick, translateCategory } = useLanguage();
  const [savedAtMap, setSavedAtMap] =
    useState<Record<string, string>>(initialSavedAtMap);
  const [busyFavoriteId, setBusyFavoriteId] = useState<string | null>(null);

  useEffect(() => {
    const resolved = resolveInitialFavorites(
      userId,
      initialSavedAtMap,
      favoritesDbReady
    );
    const timer = setTimeout(() => {
      setSavedAtMap(resolved);
    }, 0);
    return () => clearTimeout(timer);
  }, [userId, initialSavedAtMap, favoritesDbReady]);

  async function handleToggleFavorite(pro: MarketplaceProfessional) {
    if (busyFavoriteId || pro.is_self) return;
    const currentlyFavorite = Boolean(savedAtMap[pro.profile_id]);
    setBusyFavoriteId(pro.profile_id);
    const previous = savedAtMap;

    const optimistic = { ...savedAtMap };
    if (currentlyFavorite) {
      delete optimistic[pro.profile_id];
    } else {
      optimistic[pro.profile_id] = new Date().toISOString();
    }
    setSavedAtMap(optimistic);

    try {
      const result = await toggleFavoriteProfessional({
        userId,
        professionalId: pro.profile_id,
        isCurrentlyFavorite: currentlyFavorite,
      });
      toast({
        tone: result.isFavorite ? "success" : "info",
        title: result.isFavorite
          ? t("favorites.toast.savedTitle")
          : t("favorites.toast.removedTitle"),
        description: result.isFavorite
          ? t("favorites.toast.savedDesc", { name: pro.full_name })
          : t("favorites.toast.removedDesc", { name: pro.full_name }),
      });
    } catch (err) {
      setSavedAtMap(previous);
      toast({
        tone: "error",
        title: t("favorites.toast.errorTitle"),
        description:
          err instanceof Error ? err.message : t("favorites.toast.errorDesc"),
      });
    } finally {
      setBusyFavoriteId(null);
    }
  }
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedJobCategoryId, setSelectedJobCategoryId] = useState<number | null>(
    null
  );
  const [selectedJobLabel, setSelectedJobLabel] = useState<string | null>(null);

  // Filter modal active values
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [minRating, setMinRating] = useState<string>("0");
  const [minExperience, setMinExperience] = useState<string>("0");
  const [minLevel, setMinLevel] = useState<string>("0");
  const [priceRange, setPriceRange] = useState<PriceRangeFilter>("all");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<ProfessionalSortBy>("popular");

  // Modal open + draft values
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  const [draftCategoryId, setDraftCategoryId] = useState<string>("all");
  const [draftAreaId, setDraftAreaId] = useState<string>("all");
  const [draftMinRating, setDraftMinRating] = useState<string>("0");
  const [draftMinExp, setDraftMinExp] = useState<string>("0");
  const [draftMinLevel, setDraftMinLevel] = useState<string>("0");
  const [draftPriceRange, setDraftPriceRange] =
    useState<PriceRangeFilter>("all");
  const [draftAvailableOnly, setDraftAvailableOnly] = useState(false);
  const [draftVerifiedOnly, setDraftVerifiedOnly] = useState(false);
  const [draftFavoritesOnly, setDraftFavoritesOnly] = useState(false);
  const [draftSortBy, setDraftSortBy] =
    useState<ProfessionalSortBy>("popular");

  // Intelligent search API result state
  const [smartMatchState, setSmartMatchState] = useState<{
    query: string;
    ids: string[];
    detectedIntent: string | null;
    engine: "local-tfidf" | "python-insight";
  } | null>(null);
  const [isSearchingApi, setIsSearchingApi] = useState(false);

  const [page, setPage] = useState(1);

  const searchPayloadCandidates = useMemo(
    () =>
      professionals.map((p) => ({
        profile_id: p.profile_id,
        full_name: p.full_name,
        bio: p.bio ?? "",
        category_names: p.category_names,
        skill_tags: p.skill_tags,
        area_names: p.area_names,
        avg_rating: p.avg_rating ?? 0,
        rating_count: p.rating_count,
        years_experience: p.years_experience,
        availability: p.availability,
      })),
    [professionals]
  );

  // Call intelligent search endpoint (Python insight TF-IDF + classifier with TS fallback)
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!clean) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearchingApi(true);
      void fetch("/api/professionals/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          query: clean,
          candidates: searchPayloadCandidates,
        }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error("Search request failed");
          return (await res.json()) as {
            ids?: string[];
            detectedIntent?: string | null;
            engine?: "local-tfidf" | "python-insight";
          };
        })
        .then((data) => {
          if (cancelled || !Array.isArray(data.ids)) return;
          setSmartMatchState({
            query: clean,
            ids: data.ids,
            detectedIntent: data.detectedIntent ?? null,
            engine: data.engine === "python-insight" ? "python-insight" : "local-tfidf",
          });
        })
        .catch(() => {
          // Local instant ranker already covers results cleanly
        })
        .finally(() => {
          if (!cancelled) setIsSearchingApi(false);
        });
    }, 240);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchPayloadCandidates]);

  // Build Popular Job boxes from real popularJobs + active categories
  const popularJobBoxes = useMemo<PopularJobBoxItem[]>(() => {
    const proCountsByCategory = new Map<number, number>();
    for (const pro of professionals) {
      for (const cid of pro.category_ids) {
        proCountsByCategory.set(cid, (proCountsByCategory.get(cid) ?? 0) + 1);
      }
    }

    const boxes: PopularJobBoxItem[] = [];
    const seenCategories = new Set<number>();

    for (const job of popularJobs) {
      if (seenCategories.has(job.category_id)) continue;
      seenCategories.add(job.category_id);
      const count = proCountsByCategory.get(job.category_id) ?? 0;
      boxes.push({
        key: `job-${job.id}`,
        categoryId: job.category_id,
        categoryName: job.category_name,
        title: job.title,
        subtitle: `${job.category_name} · ${count} ${count === 1 ? "pro" : "pros"}`,
        proCount: count,
        imageSrc: getJobCardImage(job.category_name),
      });
    }

    for (const cat of categories) {
      if (seenCategories.has(cat.id)) continue;
      seenCategories.add(cat.id);
      const count = proCountsByCategory.get(cat.id) ?? 0;
      boxes.push({
        key: `cat-${cat.id}`,
        categoryId: cat.id,
        categoryName: cat.name,
        title: cat.name,
        subtitle: `${count} ${count === 1 ? "specialist" : "specialists"} ready`,
        proCount: count,
        imageSrc: getJobCardImage(cat.name),
      });
    }

    return boxes;
  }, [popularJobs, categories, professionals]);

  const marqueeBoxes = useMemo<PopularJobBoxItem[]>(() => {
    if (popularJobBoxes.length === 0) return [];
    const expanded: PopularJobBoxItem[] = [];
    let round = 0;
    while (expanded.length < 6) {
      for (const box of popularJobBoxes) {
        expanded.push({
          ...box,
          key: round === 0 ? box.key : `${box.key}-r${round}`,
        });
      }
      round += 1;
    }
    return expanded;
  }, [popularJobBoxes]);

  const marqueeViewportRef = useRef<HTMLDivElement | null>(null);
  const marqueeTrackRef = useRef<HTMLDivElement | null>(null);
  const isMarqueePausedRef = useRef(false);
  const marqueeOffsetRef = useRef(0);
  const marqueeManualDeltaRef = useRef(0);

  const favoriteCount = useMemo(
    () =>
      professionals.filter(
        (pro) => !pro.is_self && Boolean(savedAtMap[pro.profile_id])
      ).length,
    [professionals, savedAtMap]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedJobCategoryId !== null) count += 1;
    if (selectedAreaId !== "all") count += 1;
    if (minRating !== "0") count += 1;
    if (minExperience !== "0") count += 1;
    if (minLevel !== "0") count += 1;
    if (priceRange !== "all") count += 1;
    if (availableOnly) count += 1;
    if (verifiedOnly) count += 1;
    if (favoritesOnly) count += 1;
    if (sortBy !== "popular") count += 1;
    return count;
  }, [
    selectedJobCategoryId,
    selectedAreaId,
    minRating,
    minExperience,
    minLevel,
    priceRange,
    availableOnly,
    verifiedOnly,
    favoritesOnly,
    sortBy,
  ]);

  function openFiltersModal() {
    setDraftCategoryId(
      selectedJobCategoryId !== null ? String(selectedJobCategoryId) : "all"
    );
    setDraftAreaId(selectedAreaId);
    setDraftMinRating(minRating);
    setDraftMinExp(minExperience);
    setDraftMinLevel(minLevel);
    setDraftPriceRange(priceRange);
    setDraftAvailableOnly(availableOnly);
    setDraftVerifiedOnly(verifiedOnly);
    setDraftFavoritesOnly(favoritesOnly);
    setDraftSortBy(sortBy);
    setFilterModalOpen(true);
  }

  function applyModalFilters(e: React.FormEvent) {
    e.preventDefault();
    if (draftCategoryId === "all") {
      setSelectedJobCategoryId(null);
      setSelectedJobLabel(null);
    } else {
      const catIdNum = Number(draftCategoryId);
      setSelectedJobCategoryId(catIdNum);
      setSelectedJobLabel(
        categories.find((c) => c.id === catIdNum)?.name ?? null
      );
    }
    setSelectedAreaId(draftAreaId);
    setMinRating(draftMinRating);
    setMinExperience(draftMinExp);
    setMinLevel(draftMinLevel);
    setPriceRange(draftPriceRange);
    setAvailableOnly(draftAvailableOnly);
    setVerifiedOnly(draftVerifiedOnly);
    setFavoritesOnly(draftFavoritesOnly);
    setSortBy(draftSortBy);
    setPage(1);
    setFilterModalOpen(false);
  }

  function clearModalFilters() {
    setSelectedJobCategoryId(null);
    setSelectedJobLabel(null);
    setSelectedAreaId("all");
    setMinRating("0");
    setMinExperience("0");
    setMinLevel("0");
    setPriceRange("all");
    setAvailableOnly(false);
    setVerifiedOnly(false);
    setFavoritesOnly(false);
    setSortBy("popular");
    setDraftCategoryId("all");
    setDraftAreaId("all");
    setDraftMinRating("0");
    setDraftMinExp("0");
    setDraftMinLevel("0");
    setDraftPriceRange("all");
    setDraftAvailableOnly(false);
    setDraftVerifiedOnly(false);
    setDraftFavoritesOnly(false);
    setDraftSortBy("popular");
    setPage(1);
    setFilterModalOpen(false);
  }

  function resetAllFilters() {
    setSearchQuery("");
    setSelectedJobCategoryId(null);
    setSelectedJobLabel(null);
    setSelectedAreaId("all");
    setMinRating("0");
    setMinExperience("0");
    setMinLevel("0");
    setPriceRange("all");
    setAvailableOnly(false);
    setVerifiedOnly(false);
    setFavoritesOnly(false);
    setSortBy("popular");
    setDraftCategoryId("all");
    setDraftAreaId("all");
    setDraftMinRating("0");
    setDraftMinExp("0");
    setDraftMinLevel("0");
    setDraftPriceRange("all");
    setDraftAvailableOnly(false);
    setDraftVerifiedOnly(false);
    setDraftFavoritesOnly(false);
    setDraftSortBy("popular");
    setSmartMatchState(null);
    setPage(1);
    setFilterModalOpen(false);
  }

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;

  // Smooth continuous GPU-accelerated right-to-left sliding carousel
  // Caches halfWidth via ResizeObserver and pauses rAF when offscreen or tab-hidden.
  useEffect(() => {
    if (isSearching || favoritesOnly || marqueeBoxes.length === 0) {
      return;
    }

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
  }, [isSearching, favoritesOnly, marqueeBoxes.length]);

  function handleManualSlide(direction: "left" | "right") {
    const el = marqueeViewportRef.current;
    const step = el && el.clientWidth >= 768 ? 512 : 256;
    marqueeManualDeltaRef.current += direction === "right" ? step : -step;
  }

  // Precompute local TF-IDF corpus index once per professionals array
  const searchIndex = useMemo(
    () => buildProfessionalSearchIndex(professionals),
    [professionals]
  );
  const deferredQuery = useDeferredValue(trimmedQuery);

  // Determine search matches: prefer synced Python API result when query matches, else instant indexed TF-IDF ranker
  const effectiveSearchResult = useMemo(() => {
    if (!deferredQuery) return null;
    if (smartMatchState && smartMatchState.query === deferredQuery) {
      return smartMatchState;
    }
    return rankIndexedProfessionals(searchIndex, deferredQuery);
  }, [deferredQuery, smartMatchState, searchIndex]);

  const { searchIdSet, searchOrderMap } = useMemo(() => {
    if (!effectiveSearchResult) {
      return {
        searchIdSet: null as Set<string> | null,
        searchOrderMap: undefined as Map<string, number> | undefined,
      };
    }
    const idSet = new Set(effectiveSearchResult.ids);
    const orderMap = new Map<string, number>();
    effectiveSearchResult.ids.forEach((id, idx) => {
      orderMap.set(id, idx);
    });
    return { searchIdSet: idSet, searchOrderMap: orderMap };
  }, [effectiveSearchResult]);

  const filteredProfessionals = useMemo(() => {
    const matches = filterProfessionalsList(professionals, {
      categoryId:
        selectedJobCategoryId !== null ? String(selectedJobCategoryId) : "all",
      areaId: selectedAreaId,
      minRating,
      minExperience,
      minLevel,
      priceRange,
      availableOnly,
      verifiedOnly,
      favoritesOnly,
      savedAtMap,
      searchIdSet,
    });
    return sortProfessionals(matches, sortBy, searchOrderMap);
  }, [
    professionals,
    selectedJobCategoryId,
    selectedAreaId,
    minRating,
    minExperience,
    minLevel,
    priceRange,
    availableOnly,
    verifiedOnly,
    favoritesOnly,
    savedAtMap,
    searchIdSet,
    searchOrderMap,
    sortBy,
  ]);

  const draftMatchCount = useMemo(() => {
    if (!filterModalOpen) return 0;
    return filterProfessionalsList(professionals, {
      categoryId: draftCategoryId,
      areaId: draftAreaId,
      minRating: draftMinRating,
      minExperience: draftMinExp,
      minLevel: draftMinLevel,
      priceRange: draftPriceRange,
      availableOnly: draftAvailableOnly,
      verifiedOnly: draftVerifiedOnly,
      favoritesOnly: draftFavoritesOnly,
      savedAtMap,
      searchIdSet,
    }).length;
  }, [
    filterModalOpen,
    professionals,
    draftCategoryId,
    draftAreaId,
    draftMinRating,
    draftMinExp,
    draftMinLevel,
    draftPriceRange,
    draftAvailableOnly,
    draftVerifiedOnly,
    draftFavoritesOnly,
    savedAtMap,
    searchIdSet,
  ]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProfessionals.length / PAGE_SIZE)
  );
  const safePage = Math.min(page, totalPages);
  const pagedProfessionals = useMemo(
    () =>
      filteredProfessionals.slice(
        (safePage - 1) * PAGE_SIZE,
        safePage * PAGE_SIZE
      ),
    [filteredProfessionals, safePage]
  );

  const router = useRouter();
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

  const {
    visibleItems: visibleProfessionals,
    hasMore: hasMoreProfessionals,
    sentinelRef: proSentinelRef,
  } = useProgressiveList(pagedProfessionals, {
    initialCount: 8,
    batchSize: 8,
    resetKey: `${safePage}:${filteredProfessionals.length}`,
  });

  function handleSelectJobBox(box: PopularJobBoxItem) {
    if (selectedJobCategoryId === box.categoryId) {
      setSelectedJobCategoryId(null);
      setSelectedJobLabel(null);
      setPage(1);
      return;
    }
    setSelectedJobCategoryId(box.categoryId);
    setSelectedJobLabel(box.categoryName);
    setPage(1);
    if (typeof document !== "undefined") {
      document
        .getElementById("popular-pros-heading")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const sectionHeading = isSearching
    ? pick("Search results", "تلاش کے نتائج")
    : selectedJobLabel
      ? pick(
          `${selectedJobLabel} professionals`,
          `${translateCategory(selectedJobLabel)} کے ماہرین`
        )
      : favoritesOnly
        ? t("favorites.title")
        : pick("Popular professionals", "مقبول ماہرین");

  const hasAnyRefinement =
    isSearching || selectedJobCategoryId !== null || activeFilterCount > 0;

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];

    if (selectedJobCategoryId !== null) {
      const catName =
        categories.find((c) => c.id === selectedJobCategoryId)?.name ??
        selectedJobLabel ??
        "";
      chips.push({
        key: "category",
        label: catName ? translateCategory(catName) : pick("Trade", "شعبہ"),
        onRemove: () => {
          setSelectedJobCategoryId(null);
          setSelectedJobLabel(null);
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

    if (minRating !== "0") {
      chips.push({
        key: "rating",
        label: `${minRating}+ ★`,
        onRemove: () => {
          setMinRating("0");
          setPage(1);
        },
      });
    }

    if (minExperience !== "0") {
      chips.push({
        key: "exp",
        label: pick(`${minExperience}+ yrs`, `${minExperience}+ سال`),
        onRemove: () => {
          setMinExperience("0");
          setPage(1);
        },
      });
    }

    if (minLevel !== "0") {
      chips.push({
        key: "level",
        label: pick(`Level ${minLevel}+`, `لیول ${minLevel}+`),
        onRemove: () => {
          setMinLevel("0");
          setPage(1);
        },
      });
    }

    if (priceRange !== "all") {
      const priceLabels: Record<Exclude<PriceRangeFilter, "all">, string> = {
        under_2k: pick("Under PKR 2,000", "2,000 روپے سے کم"),
        "2k_5k": pick("PKR 2,000 – 5,000", "2,000 – 5,000 روپے"),
        "5k_15k": pick("PKR 5,000 – 15,000", "5,000 – 15,000 روپے"),
        over_15k: pick("Over PKR 15,000", "15,000 روپے سے زیادہ"),
      };
      chips.push({
        key: "price",
        label: priceLabels[priceRange],
        onRemove: () => {
          setPriceRange("all");
          setPage(1);
        },
      });
    }

    if (sortBy !== "popular") {
      const sortLabels: Record<Exclude<ProfessionalSortBy, "popular">, string> = {
        rating: t("customer.pros.sortTopRated"),
        completed: t("customer.pros.sortMostCompleted"),
        experience: t("customer.pros.sortExperience"),
        reviews: pick("Most reviewed", "سب سے زیادہ ریویوز"),
        price_low: pick("Lowest starting price", "کم ترین ابتدائی قیمت"),
        level: pick("Highest level", "اعلیٰ ترین لیول"),
      };
      chips.push({
        key: "sort",
        label: `${pick("Sort", "ترتیب")}: ${sortLabels[sortBy]}`,
        onRemove: () => {
          setSortBy("popular");
          setPage(1);
        },
      });
    }

    if (availableOnly) {
      chips.push({
        key: "available",
        label: pick("Available now", "ابھی دستیاب"),
        onRemove: () => {
          setAvailableOnly(false);
          setPage(1);
        },
      });
    }

    if (verifiedOnly) {
      chips.push({
        key: "verified",
        label: t("common.verified"),
        onRemove: () => {
          setVerifiedOnly(false);
          setPage(1);
        },
      });
    }

    if (favoritesOnly) {
      chips.push({
        key: "favorites",
        label: pick("Favourites", "پسندیدہ"),
        onRemove: () => {
          setFavoritesOnly(false);
          setDraftFavoritesOnly(false);
          setPage(1);
        },
      });
    }

    return chips;
  }, [
    selectedJobCategoryId,
    selectedJobLabel,
    categories,
    selectedAreaId,
    areas,
    minRating,
    minExperience,
    minLevel,
    priceRange,
    sortBy,
    availableOnly,
    verifiedOnly,
    favoritesOnly,
    pick,
    t,
    translateCategory,
  ]);

  return (
    <div className="min-w-0 space-y-8 pb-16">
      <section className="space-y-5 border-b border-[var(--border)] pb-6">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-[28px]">
            {t("customer.pros.title")}
          </h1>
          <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
            <span className="h-1 w-8 rounded-full bg-[var(--brand)]" />
            <span className="h-1 w-4 rounded-full bg-[var(--secondary)]" />
            <span className="h-1 w-1.5 rounded-full bg-[var(--accent)]" />
          </div>
        </div>

        <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <label htmlFor="pro-smart-search" className="sr-only">
              {t("customer.pros.searchPlaceholder")}
            </label>
            <input
              id="pro-smart-search"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder={t("customer.pros.searchPlaceholder")}
              className="h-12 w-full rounded-full border border-[var(--border-strong)] bg-[var(--surface)] ps-11 pe-11 text-sm text-[var(--text)] placeholder:text-[var(--text-placeholder)] transition-all duration-150 focus:border-[var(--brand)] focus:outline-none focus:ring-4 focus:ring-[var(--brand)]/15"
            />
            {searchQuery.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSmartMatchState(null);
                  setPage(1);
                }}
                aria-label={t("common.clear")}
                className="absolute end-3.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 md:shrink-0 md:flex-nowrap">
            <button
              type="button"
              aria-pressed={favoritesOnly}
              onClick={() => {
                setFavoritesOnly((prev) => {
                  const next = !prev;
                  setDraftFavoritesOnly(next);
                  return next;
                });
                setPage(1);
              }}
              className={`inline-flex h-12 flex-1 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border px-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] md:flex-initial ${
                favoritesOnly
                  ? "border-[var(--secondary)] bg-[var(--secondary-soft)] text-[var(--secondary-ink)]"
                  : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--secondary)] hover:bg-[var(--secondary-soft)] hover:text-[var(--secondary-ink)]"
              }`}
            >
              <Heart
                className={`h-4 w-4 transition-colors duration-150 ${
                  favoritesOnly
                    ? "fill-[var(--secondary)] text-[var(--secondary)]"
                    : "text-[var(--secondary)]"
                }`}
                aria-hidden="true"
              />
              <span>{pick("Favourites", "پسندیدہ")}</span>
              {favoriteCount > 0 && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                    favoritesOnly
                      ? "bg-[var(--secondary)] text-[var(--ink)]"
                      : "bg-[var(--secondary-soft)] text-[var(--secondary-ink)]"
                  }`}
                >
                  {favoriteCount}
                </span>
              )}
            </button>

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
          </div>
        </div>

        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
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
            <button
              type="button"
              onClick={clearModalFilters}
              className="px-1 text-xs font-medium text-[var(--primary)] hover:underline"
            >
              {pick("Clear all", "سب صاف کریں")}
            </button>
          </div>
        )}
      </section>

      {!isSearching && !favoritesOnly && marqueeBoxes.length > 0 && (
        <section
          aria-labelledby="popular-jobs-heading"
          className="min-w-0 space-y-3 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="popular-jobs-heading"
                className="text-lg font-semibold text-[var(--text)]"
              >
                {pick("Popular jobs", "مقبول کام")}
              </h2>
            </div>
            {selectedJobCategoryId !== null && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedJobCategoryId(null);
                  setSelectedJobLabel(null);
                  setPage(1);
                }}
              >
                {pick("Show all professionals", "تمام ماہرین دکھائیں")}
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
              className="absolute left-2 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-[var(--shadow-popover)] transition-all duration-150 hover:scale-105 hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Scroll popular jobs right"
              onClick={() => handleManualSlide("right")}
              className="absolute right-2 top-1/2 z-20 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]/95 text-[var(--primary)] shadow-[var(--shadow-popover)] transition-all duration-150 hover:scale-105 hover:border-[var(--primary)]/50 hover:bg-[var(--primary-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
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
                style={{
                  display: "flex",
                  flexDirection: "row",
                  flexWrap: "nowrap",
                  alignItems: "stretch",
                  width: "max-content",
                }}
              >
                {[0, 1].map((dupIndex) => (
                  <div
                    key={dupIndex}
                    aria-hidden={dupIndex === 1 || undefined}
                    className="flex shrink-0 flex-row flex-nowrap items-stretch gap-4 pr-4"
                    style={{
                      display: "flex",
                      flexDirection: "row",
                      flexWrap: "nowrap",
                      alignItems: "stretch",
                      flexShrink: 0,
                      gap: "1rem",
                      paddingRight: "1rem",
                    }}
                  >
                    {marqueeBoxes.map((box) => {
                      const isSelected =
                        selectedJobCategoryId === box.categoryId;
                      const theme = getTradeTheme(box.categoryName);
                      return (
                        <button
                          key={`${dupIndex}-${box.key}`}
                          type="button"
                          tabIndex={dupIndex === 1 ? -1 : 0}
                          aria-pressed={dupIndex === 0 ? isSelected : undefined}
                          onClick={() => handleSelectJobBox(box)}
                          className={`group flex h-[224px] w-[240px] shrink-0 flex-col overflow-hidden rounded-[var(--radius-surface)] border bg-[var(--surface)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-popover)] ${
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
                              sizes="240px"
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
      )}

      {/* Popular Professionals / Search Results Grid */}
      <section
        aria-labelledby="popular-pros-heading"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2
              id="popular-pros-heading"
              className="text-lg font-semibold text-[var(--text)]"
            >
              {sectionHeading}
            </h2>
            <span className="inline-flex h-6 items-center rounded-full bg-[var(--surface-muted)] px-2.5 text-xs font-medium tabular-nums text-[var(--text-muted)]">
              {filteredProfessionals.length}
            </span>
            {effectiveSearchResult?.detectedIntent && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-[var(--primary-soft)] px-3 text-xs font-medium text-[var(--primary)]">
                <Zap className="h-3 w-3" aria-hidden="true" />
                <span>Smart match: {effectiveSearchResult.detectedIntent}</span>
              </span>
            )}
            {isSearchingApi && (
              <span className="text-xs text-[var(--text-muted)]">
                Refining matches...
              </span>
            )}
          </div>

          {hasAnyRefinement && (
            <Button variant="ghost" size="sm" onClick={resetAllFilters}>
              Reset all
            </Button>
          )}
        </div>

        {professionals.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Users className="h-5 w-5" aria-hidden="true" />}
              title="No approved professionals listed yet"
              description="Post a job request so professionals can send you quotes as they join your area."
              action={
                <Button variant="primary" onClick={navigateToPostJob}>
                  {t("customer.overview.postJob")}
                </Button>
              }
            />
          </Card>
        ) : filteredProfessionals.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Search className="h-5 w-5" aria-hidden="true" />}
              title="No matching professionals found"
              description="Try different search terms, adjust your filters, or post a job so matching professionals can reach out."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="secondary" onClick={resetAllFilters}>
                    Clear filters
                  </Button>
                  <Button variant="primary" onClick={navigateToPostJob}>
                    {t("customer.overview.postJob")}
                  </Button>
                </div>
              }
            />
          </Card>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-5 sm:auto-rows-fr sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleProfessionals.map((pro) => (
                <ProfessionalShowcaseCard
                  key={pro.profile_id}
                  pro={pro}
                  isFavorite={Boolean(savedAtMap[pro.profile_id])}
                  busyFavorite={busyFavoriteId === pro.profile_id}
                  onToggleFavorite={(target) => void handleToggleFavorite(target)}
                  onPrefetch={handlePrefetch}
                />
              ))}
            </div>
            {hasMoreProfessionals && (
              <div ref={proSentinelRef} aria-hidden="true" className="h-1 w-full" />
            )}

            {totalPages > 1 && (
              <Card padding="none">
                <Pagination
                  page={safePage}
                  pageSize={PAGE_SIZE}
                  totalCount={filteredProfessionals.length}
                  onPageChange={setPage}
                  itemLabel="professionals"
                />
              </Card>
            )}
          </div>
        )}
      </section>

      {/* Filters Modal */}
      <Dialog
        open={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        title={pick("Filter & sort professionals", "ماہرین کو فلٹر اور ترتیب دیں")}
        description={pick(
          "Narrow down professionals by trade, area, rating, experience, price, level, and availability.",
          "شعبہ، علاقہ، ریٹنگ، تجربہ، قیمت، لیول اور دستیابی کے مطابق ماہرین تلاش کریں۔"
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
              <Button type="submit" form="pros-filters-form">
                <span className="tabular-nums">
                  {t("common.apply")} ({draftMatchCount})
                </span>
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="pros-filters-form"
          onSubmit={applyModalFilters}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="modal-category"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Trade category", "شعبہ")}
              </label>
              <Select
                id="modal-category"
                value={draftCategoryId}
                onChange={(e) => setDraftCategoryId(e.target.value)}
              >
                <option value="all">{t("customer.pros.allCategories")}</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={String(cat.id)}>
                    {translateCategory(cat.name)}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-area"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Service area", "سروس علاقہ")}
              </label>
              <Select
                id="modal-area"
                value={draftAreaId}
                onChange={(e) => setDraftAreaId(e.target.value)}
              >
                <option value="all">{t("customer.pros.allAreas")}</option>
                {areas.map((area) => (
                  <option key={area.id} value={String(area.id)}>
                    {area.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-rating"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Minimum rating", "کم از کم ریٹنگ")}
              </label>
              <Select
                id="modal-rating"
                value={draftMinRating}
                onChange={(e) => setDraftMinRating(e.target.value)}
              >
                <option value="0">{pick("Any rating", "کوئی بھی ریٹنگ")}</option>
                <option value="4.5">4.5+ ★</option>
                <option value="4">4.0+ ★</option>
                <option value="3.5">3.5+ ★</option>
                <option value="3">3.0+ ★</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-exp"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Experience", "تجربہ")}
              </label>
              <Select
                id="modal-exp"
                value={draftMinExp}
                onChange={(e) => setDraftMinExp(e.target.value)}
              >
                <option value="0">{pick("Any experience", "کوئی بھی تجربہ")}</option>
                <option value="1">{pick("1+ years", "1+ سال")}</option>
                <option value="3">{pick("3+ years", "3+ سال")}</option>
                <option value="5">{pick("5+ years", "5+ سال")}</option>
                <option value="10">{pick("10+ years", "10+ سال")}</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-price"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Starting price range", "ابتدائی قیمت کی حد")}
              </label>
              <Select
                id="modal-price"
                value={draftPriceRange}
                onChange={(e) =>
                  setDraftPriceRange(e.target.value as PriceRangeFilter)
                }
              >
                <option value="all">{pick("Any price", "کوئی بھی قیمت")}</option>
                <option value="under_2k">{pick("Under PKR 2,000", "2,000 روپے سے کم")}</option>
                <option value="2k_5k">{pick("PKR 2,000 – 5,000", "2,000 – 5,000 روپے")}</option>
                <option value="5k_15k">{pick("PKR 5,000 – 15,000", "5,000 – 15,000 روپے")}</option>
                <option value="over_15k">{pick("Over PKR 15,000", "15,000 روپے سے زیادہ")}</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="modal-level"
                className="block text-sm font-medium text-[var(--text)]"
              >
                {pick("Pro level", "ماہر لیول")}
              </label>
              <Select
                id="modal-level"
                value={draftMinLevel}
                onChange={(e) => setDraftMinLevel(e.target.value)}
              >
                <option value="0">{pick("Any level", "کوئی بھی لیول")}</option>
                <option value="3">{pick("Level 3+ (Rising Pro)", "لیول 3+ (ابھرتا ہوا ماہر)")}</option>
                <option value="5">{pick("Level 5+ (Skilled Pro)", "لیول 5+ (ہنرمند ماہر)")}</option>
                <option value="8">{pick("Level 8+ (Trusted Pro)", "لیول 8+ (قابلِ اعتماد ماہر)")}</option>
                <option value="11">{pick("Level 11+ (Expert Pro)", "لیول 11+ (ماہرِ اعلیٰ)")}</option>
                <option value="15">{pick("Level 15+ (Master Pro)", "لیول 15+ (ماسٹر ماہر)")}</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal-sort"
              className="block text-sm font-medium text-[var(--text)]"
            >
              {t("customer.pros.sortBy")}
            </label>
            <Select
              id="modal-sort"
              value={draftSortBy}
              onChange={(e) =>
                setDraftSortBy(e.target.value as ProfessionalSortBy)
              }
            >
              <option value="popular">{t("customer.pros.sortBestMatch")}</option>
              <option value="rating">{t("customer.pros.sortTopRated")}</option>
              <option value="completed">{t("customer.pros.sortMostCompleted")}</option>
              <option value="experience">{t("customer.pros.sortExperience")}</option>
              <option value="reviews">{pick("Most reviewed", "سب سے زیادہ ریویوز")}</option>
              <option value="price_low">{pick("Lowest starting price", "کم ترین ابتدائی قیمت")}</option>
              <option value="level">{pick("Highest level", "اعلیٰ ترین لیول")}</option>
            </Select>
          </div>

          <div className="grid gap-1 pt-1 sm:grid-cols-2">
            <Checkbox
              label={t("customer.pros.availableOnly")}
              checked={draftAvailableOnly}
              onChange={setDraftAvailableOnly}
            />
            <Checkbox
              label={pick("Verified professionals only", "صرف تصدیق شدہ ماہرین")}
              checked={draftVerifiedOnly}
              onChange={setDraftVerifiedOnly}
            />
            <Checkbox
              label={t("customer.pros.favoritesOnly")}
              checked={draftFavoritesOnly}
              onChange={setDraftFavoritesOnly}
            />
          </div>
        </form>
      </Dialog>

      {/* Floating Bottom-End Post a Job Button */}
      <div className="fixed bottom-36 end-4 z-20 sm:bottom-22 sm:end-6">
        <button
          type="button"
          onClick={navigateToPostJob}
          aria-label={t("customer.overview.postJob")}
          title={t("customer.overview.postJob")}
          className="inline-flex h-13 w-13 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--surface-white)] shadow-[0_14px_30px_-6px_color-mix(in_srgb,_var(--primary)_45%,_transparent)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--primary-hover)] hover:shadow-[0_18px_36px_-6px_color-mix(in_srgb,_var(--primary)_55%,_transparent)] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
