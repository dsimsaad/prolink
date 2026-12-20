"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  CheckCircle2,
  Heart,
  MapPin,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  UserSearch,
  X,
} from "lucide-react";
import { formatKarachiDate, formatPkr } from "@/lib/customer/format";
import {
  getDefaultProfessionalImage,
  getTradeTheme,
} from "@/lib/customer/marketplace-images";
import {
  resolveInitialFavorites,
  toggleFavoriteProfessional,
} from "@/lib/customer/favorites-client";
import type {
  CategoryOption,
  MarketplaceProfessional,
} from "@/lib/customer/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Checkbox, Input, Select } from "@/components/ui/form-controls";
import { LevelBadge } from "@/components/ui/level-badge";
import { RatingDisplay } from "@/components/ui/rating-display";
import { StatCard } from "@/components/ui/stat-card";
import { useToast } from "@/components/ui/toast";

type FavoriteSortBy = "recent" | "rating" | "experience";

function availabilityPill(avail: MarketplaceProfessional["availability"]) {
  if (avail === "available") {
    return {
      classes: "bg-[var(--success-soft)] text-[var(--success)] border-[var(--success-border)]",
      dot: "bg-[var(--success)]",
    };
  }
  if (avail === "busy") {
    return {
      classes: "bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--accent-border)]",
      dot: "bg-[var(--accent-ink)]",
    };
  }
  return {
    classes: "bg-[var(--surface-muted)] text-[var(--muted)] border-[var(--border)]",
    dot: "bg-[var(--muted)]",
  };
}

export function FavoritesClient({
  userId,
  allProfessionals,
  categories,
  initialSavedAtMap,
  favoritesDbReady,
}: {
  userId: string;
  allProfessionals: MarketplaceProfessional[];
  categories: CategoryOption[];
  initialSavedAtMap: Record<string, string>;
  favoritesDbReady: boolean;
}) {
  const { t, translateCategory, translateStatus } = useLanguage();
  const { toast } = useToast();

  const [savedAtMap, setSavedAtMap] =
    useState<Record<string, string>>(initialSavedAtMap);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sortBy, setSortBy] = useState<FavoriteSortBy>("recent");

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

  const savedProfessionals = useMemo(() => {
    return allProfessionals.filter(
      (pro) => !pro.is_self && Boolean(savedAtMap[pro.profile_id])
    );
  }, [allProfessionals, savedAtMap]);

  const availableCount = useMemo(
    () =>
      savedProfessionals.filter((pro) => pro.availability === "available")
        .length,
    [savedProfessionals]
  );

  const verifiedCount = useMemo(
    () => savedProfessionals.filter((pro) => pro.verified).length,
    [savedProfessionals]
  );

  const filteredProfessionals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const catIdNum =
      selectedCategoryId === "all" ? null : Number(selectedCategoryId);

    const list = savedProfessionals.filter((pro) => {
      if (availableOnly && pro.availability !== "available") return false;
      if (catIdNum !== null && !pro.category_ids.includes(catIdNum)) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        pro.full_name,
        pro.bio,
        ...pro.category_names,
        ...pro.area_names,
        ...pro.skill_tags,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === "rating") {
        const ra = a.avg_rating ?? 0;
        const rb = b.avg_rating ?? 0;
        if (rb !== ra) return rb - ra;
        return b.rating_count - a.rating_count;
      }
      if (sortBy === "experience") {
        if (b.years_experience !== a.years_experience) {
          return b.years_experience - a.years_experience;
        }
        return (b.avg_rating ?? 0) - (a.avg_rating ?? 0);
      }
      const ta = new Date(savedAtMap[a.profile_id] ?? 0).getTime();
      const tb = new Date(savedAtMap[b.profile_id] ?? 0).getTime();
      return tb - ta;
    });
  }, [
    savedProfessionals,
    searchQuery,
    selectedCategoryId,
    availableOnly,
    sortBy,
    savedAtMap,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategoryId !== "all" ||
    availableOnly ||
    sortBy !== "recent";

  function handleResetFilters() {
    setSearchQuery("");
    setSelectedCategoryId("all");
    setAvailableOnly(false);
    setSortBy("recent");
  }

  async function handleRemoveFavorite(pro: MarketplaceProfessional) {
    if (busyId) return;
    setBusyId(pro.profile_id);
    const previous = savedAtMap;

    const next = { ...savedAtMap };
    delete next[pro.profile_id];
    setSavedAtMap(next);

    try {
      await toggleFavoriteProfessional({
        userId,
        professionalId: pro.profile_id,
        isCurrentlyFavorite: true,
      });
      toast({
        tone: "info",
        title: t("favorites.toast.removedTitle"),
        description: t("favorites.toast.removedDesc", { name: pro.full_name }),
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
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Favorite professionals"
        titleKey="favorites.title"
        primaryAction={{
          label: t("shell.nav.findProfessionals"),
          href: "/dashboard/professionals",
          icon: <UserSearch className="h-4 w-4 shrink-0" aria-hidden="true" />,
        }}
      />

      {/* Summary Strip */}
      <div className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label={t("favorites.stat.saved")}
          value={savedProfessionals.length}
          accent="rose"
          icon={<Heart className="h-5 w-5" />}
        />
        <StatCard
          label={t("favorites.stat.available")}
          value={availableCount}
          accent="emerald"
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
        <StatCard
          label={t("favorites.stat.verified")}
          value={verifiedCount}
          accent="teal"
          icon={<ShieldCheck className="h-5 w-5" />}
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {/* Filters & Search */}
      {savedProfessionals.length > 0 && (
        <Card className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px_190px]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("favorites.search.placeholder")}
                aria-label={t("favorites.search.placeholder")}
                className="ps-10 pe-9"
              />
              {searchQuery.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label={t("activity.search.clear")}
                  className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <Select
              aria-label={t("favorites.filter.categoryLabel")}
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
            >
              <option value="all">{t("favorites.filter.allCategories")}</option>
              {categories.map((cat) => (
                <option key={cat.id} value={String(cat.id)}>
                  {translateCategory(cat.name)}
                </option>
              ))}
            </Select>

            <Select
              aria-label={t("customer.pros.sortBy")}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as FavoriteSortBy)}
            >
              <option value="recent">{t("favorites.sort.recent")}</option>
              <option value="rating">{t("customer.pros.sortTopRated")}</option>
              <option value="experience">
                {t("customer.pros.sortExperience")}
              </option>
            </Select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
            <Checkbox
              label={t("customer.pros.availableOnly")}
              checked={availableOnly}
              onChange={setAvailableOnly}
            />

            <div className="flex items-center gap-3">
              <span className="text-xs text-[var(--text-muted)]">
                {t("favorites.showingCount", {
                  shown: filteredProfessionals.length,
                  total: savedProfessionals.length,
                })}
              </span>
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  {t("activity.filter.reset")}
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Cards or Empty State */}
      {savedProfessionals.length === 0 ? (
        <Card>
          <EmptyState
            mascotPose="waving"
            title={t("favorites.empty.title")}
            description={t("favorites.empty.desc")}
            action={
              <ButtonLink
                href="/dashboard/professionals"
                variant="primary"
                icon={<UserSearch className="h-4 w-4" aria-hidden="true" />}
              >
                {t("favorites.empty.cta")}
              </ButtonLink>
            }
          />
        </Card>
      ) : filteredProfessionals.length === 0 ? (
        <Card>
          <EmptyState
            mascotPose="search"
            title={t("favorites.emptyFiltered.title")}
            description={t("favorites.emptyFiltered.desc")}
            action={
              <Button
                variant="secondary"
                onClick={handleResetFilters}
                icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
              >
                {t("activity.filter.reset")}
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 sm:auto-rows-fr sm:grid-cols-2 lg:grid-cols-3">
          {filteredProfessionals.map((pro) => {
            const primaryCategory = pro.category_names[0] ?? "Home Service";
            const theme = getTradeTheme(primaryCategory);
            const avail = availabilityPill(pro.availability);
            const coverSrc =
              pro.avatar_url ||
              getDefaultProfessionalImage(pro.category_names, pro.profile_id);
            const savedDate = savedAtMap[pro.profile_id];

            return (
              <article
                key={pro.profile_id}
                className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface)] shadow-[0_6px_22px_-10px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--primary)]/50 hover:shadow-[var(--shadow-popover)]"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--surface-muted)]">
                  <Link
                    href={`/dashboard/professionals/${pro.profile_id}`}
                    className="block h-full w-full"
                    aria-label={pro.full_name}
                  >
                    <Image
                      src={coverSrc}
                      alt={pro.full_name}
                      fill
                      unoptimized={coverSrc.startsWith("http")}
                      quality={72}
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none"
                    />
                  </Link>

                  <span
                    className={`pointer-events-none absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${avail.classes}`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${avail.dot}`}
                      aria-hidden="true"
                    />
                    <span>{translateStatus(pro.availability)}</span>
                  </span>

                  <button
                    type="button"
                    disabled={busyId === pro.profile_id}
                    onClick={() => void handleRemoveFavorite(pro)}
                    aria-label={t("favorites.action.removeAria", {
                      name: pro.full_name,
                    })}
                    title={t("favorites.action.remove")}
                    className="absolute end-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-white)]/95 text-[var(--danger)] shadow-sm ring-1 ring-[var(--danger-border)] transition-all duration-150 hover:scale-105 hover:bg-[var(--danger-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50"
                  >
                    <Heart
                      className="h-4 w-4 fill-[var(--danger)] text-[var(--danger)]"
                      aria-hidden="true"
                    />
                  </button>

                  {pro.verified && (
                    <span className="pointer-events-none absolute bottom-3 start-3 inline-flex items-center gap-1 rounded-full bg-[var(--surface-white)]/95 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand)] shadow-xs">
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t("common.verified")}</span>
                    </span>
                  )}

                  <LevelBadge
                    xp={pro.xp}
                    level={pro.level}
                    size="xs"
                    className="pointer-events-none absolute bottom-3 end-3 bg-[var(--surface-white)]/95 backdrop-blur-xs"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex max-w-[68%] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${theme.badgeBg} ${theme.badgeText} ${theme.pillBorder}`}
                      >
                        {translateCategory(primaryCategory)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-[var(--text-muted)]">
                        <Briefcase
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {t("customer.pros.yearsExp", {
                            years: pro.years_experience,
                          })}
                        </span>
                      </span>
                    </div>

                    <Link
                      href={`/dashboard/professionals/${pro.profile_id}`}
                      className="block truncate text-base font-semibold text-[var(--text)] transition-colors hover:text-[var(--primary)]"
                    >
                      {pro.full_name}
                    </Link>

                    <p className="line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed text-[var(--text-muted)]">
                      {pro.bio ||
                        `${translateCategory(primaryCategory)} · ${
                          pro.area_names.slice(0, 2).join(", ") ||
                          t("common.city")
                        }`}
                    </p>

                    {pro.area_names.length > 0 && (
                      <p className="flex items-center gap-1 truncate text-xs text-[var(--text-muted)]">
                        <MapPin
                          className="h-3.5 w-3.5 shrink-0 text-[var(--primary)]"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {pro.area_names.slice(0, 2).join(", ")}
                          {pro.area_names.length > 2
                            ? ` +${pro.area_names.length - 2}`
                            : ""}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-[var(--border)] pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <RatingDisplay
                        ratingCount={pro.rating_count}
                        avgRating={pro.avg_rating}
                      />
                      {pro.starting_price !== null && pro.starting_price > 0 ? (
                        <span className="text-xs font-semibold tabular-nums text-[var(--text)]">
                          {t("favorites.fromPrice", {
                            price: formatPkr(pro.starting_price),
                          })}
                        </span>
                      ) : savedDate ? (
                        <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                          {t("favorites.savedOn", {
                            date: formatKarachiDate(savedDate),
                          })}
                        </span>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <ButtonLink
                        href={`/dashboard/professionals/${pro.profile_id}`}
                        variant="secondary"
                        size="sm"
                        className="w-full"
                      >
                        {t("favorites.action.viewProfile")}
                      </ButtonLink>
                      <ButtonLink
                        href={`/dashboard/professionals/${pro.profile_id}?request=1`}
                        variant="primary"
                        size="sm"
                        className="w-full"
                        icon={<Send className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        {t("favorites.action.requestJob")}
                      </ButtonLink>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
