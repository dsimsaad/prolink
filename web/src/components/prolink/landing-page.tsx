"use client";

import "@/styles/landing.css";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Check,
  ClipboardList,
  Lock,
  ReceiptText,
  Search,
  Star,
  UserCheck,
  X,
} from "lucide-react";
import { BecomeProfessionalCta } from "./become-professional-cta";
import { CategoryIcon } from "./category-icon";
import { type LandingSignInTarget } from "./landing-sign-in-modal";

const LandingSignInModal = dynamic(
  () =>
    import("./landing-sign-in-modal").then((m) => m.LandingSignInModal),
  { ssr: false }
);
import { RevealBlock, RevealGroup, RevealText } from "@/components/motion";
import {
  clearClientAuthStorage,
  hasSupabaseAuthCookieClient,
} from "@/lib/preferences/cookies";
import {
  clearSigningOutClient,
  isSigningOutClient,
} from "@/lib/auth/client-sign-out";
import { SiteFooter } from "./site-footer";
import { useNavigationAccount } from "./use-navigation-account";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  SHOWCASE_IMAGE_BY_SLUG,
  getCategoryLocaleContent,
  splitHighlightSegments,
} from "@/lib/public/landing-search";
import type {
  PublicLandingProfessional,
  PublicProfessionalSearchResponse,
} from "@/lib/public/public-professionals";

export function LandingPage() {
  const account = useNavigationAccount();
  const { isLoggedIn, isAdmin, proState, reviewNote } = account;
  const showProCta =
    !isAdmin &&
    (proState === "logged_out" ||
      proState === "none" ||
      proState === "rejected");
  const { lang, t, pick, translateCategory } = useLanguage();
  const city = t("common.city");
  const popularServices = siteConfig.categories.slice(0, 6);

  // Interactive live professionals search state
  const [searchQuery, setSearchQuery] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [proResults, setProResults] = useState<PublicLandingProfessional[]>([]);
  const [totalProCount, setTotalProCount] = useState<number>(0);
  const [detectedIntent, setDetectedIntent] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [signInTarget, setSignInTarget] = useState<LandingSignInTarget | null>(
    null
  );
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const skipDebounceRef = useRef(false);

  // Selected category tab for the big showcase card (changes on click only)
  const [activeSlug, setActiveSlug] = useState<string>(
    siteConfig.categories[0].slug
  );

  const activeCategory = useMemo(
    () =>
      siteConfig.categories.find((c) => c.slug === activeSlug) ??
      siteConfig.categories[0],
    [activeSlug]
  );

  const activeCategoryContent = useMemo(
    () => getCategoryLocaleContent(activeCategory, lang),
    [activeCategory, lang]
  );

  const steps = useMemo(
    () => [
      {
        number: "01",
        hueClass: "tile-hue-cobalt",
        title: pick("Post your job request", "اپنے کام کی درخواست پوسٹ کریں"),
        description: pick(
          `Choose a trade category, describe what needs attention, and share your area in ${siteConfig.city}.`,
          `سروس کیٹیگری منتخب کریں، کام کی تفصیل لکھیں اور ${city} میں اپنا علاقہ بتائیں۔`
        ),
      },
      {
        number: "02",
        hueClass: "tile-hue-coral",
        title: pick("Receive custom offers", "تفصیلی پیشکشیں حاصل کریں"),
        description: pick(
          "Professionals send transparent pricing, arrival times, and inspection fees.",
          "ماہرین واضح ریٹس، آمد کا وقت اور معائنے کی فیس کے ساتھ پیشکشیں بھیجتے ہیں۔"
        ),
      },
      {
        number: "03",
        hueClass: "tile-hue-saffron",
        title: pick("Compare & hire", "موازنہ کریں اور منتخب کریں"),
        description: pick(
          "Compare itemised quotes and accept the best match.",
          "تفصیلی کوٹیشنز کا موازنہ کریں اور بہترین ماہر کی پیشکش منظور کریں۔"
        ),
      },
      {
        number: "04",
        hueClass: "tile-hue-sage",
        title: pick("Track & complete job", "کام ٹریک اور مکمل کریں"),
        description: pick(
          "Coordinate directly with your hired professional until the job is done.",
          "کام مکمل ہونے تک اپنے منتخب کردہ ماہر کے ساتھ براہِ راست رابطے میں رہیں۔"
        ),
      },
    ],
    [pick, city]
  );

  const trustItems = useMemo(
    () => [
      {
        title: pick(
          "Reviewed before they offer services",
          "سروس دینے سے پہلے ٹیم کا جائزہ"
        ),
        description: pick(
          "Professionals are reviewed by our team before they can offer services on ProLink.",
          "ProLink پر خدمات پیش کرنے سے پہلے ہماری ٹیم ہر پروفیشنل کی درخواست کا جائزہ لیتی ہے۔"
        ),
        tileHue: "tile-hue-cobalt",
        IconComponent: UserCheck,
      },
      {
        title: pick("Transparent Pricing", "شفاف اور واضح قیمتیں"),
        description: pick(
          "Compare clear, upfront itemised quotes and inspection fees before work begins.",
          "کام شروع ہونے سے پہلے تفصیلی کوٹیشن اور معائنے کی فیس کا واضح موازنہ کریں۔"
        ),
        tileHue: "tile-hue-coral",
        IconComponent: ReceiptText,
      },
      {
        title: pick("Private by default", "آپ کا نمبر مکمل طور پر محفوظ"),
        description: pick(
          "Your phone number is shared only after you accept an offer from the professional you choose.",
          "آپ کا فون نمبر صرف اس وقت شیئر ہوتا ہے جب آپ اپنی مرضی سے کسی پروفیشنل کی پیشکش منظور کرتے ہیں۔"
        ),
        tileHue: "tile-hue-saffron",
        IconComponent: Lock,
      },
    ],
    [pick]
  );

  const popularQueries = useMemo(
    () => [
      pick("AC not cooling", "اے سی کولنگ نہیں کر رہا"),
      pick("Water tank leakage", "واٹر ٹینک لیکیج"),
      pick("UPS breaker tripping", "یو پی ایس بریکر ٹرپ ہو رہا ہے"),
    ],
    [pick]
  );

  const justSignedOutRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("signed_out") === "1" || isSigningOutClient()) {
      justSignedOutRef.current = true;
      clearClientAuthStorage();
      clearSigningOutClient();
      if (params.has("signed_out")) {
        params.delete("signed_out");
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
        window.history.replaceState(null, "", nextUrl);
      }
      return;
    }

    if (
      justSignedOutRef.current ||
      isSigningOutClient() ||
      !hasSupabaseAuthCookieClient()
    ) {
      return;
    }

    if (isLoggedIn) {
      if (isAdmin) {
        window.location.replace("/admin");
        return;
      }
      const hasProPortal =
        proState === "approved" ||
        proState === "pending" ||
        proState === "rejected";
      if (hasProPortal) {
        window.location.replace("/pro");
        return;
      }
      window.location.replace("/dashboard");
    }
  }, [isLoggedIn, isAdmin, proState]);

  // Close search dropdown on outside pointer click
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const container = searchWrapRef.current;
      if (!container) return;
      const path =
        typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.includes(container) || container.contains(event.target as Node)) {
        return;
      }
      setDropdownOpen(false);
    }

    if (dropdownOpen) {
      document.addEventListener("pointerdown", handlePointerDown);
    }
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [dropdownOpen]);

  // Fetch matching professionals whenever dropdown opens or search query changes
  useEffect(() => {
    if (!dropdownOpen) return;

    const controller = new AbortController();
    const trimmed = searchQuery.trim();
    const delayMs = skipDebounceRef.current || !trimmed ? 0 : 160;
    skipDebounceRef.current = false;

    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      setSearchError(false);
      try {
        const res = await fetch(
          `/api/public/professionals/search?q=${encodeURIComponent(trimmed)}`,
          {
            signal: controller.signal,
            cache: "no-store",
          }
        );
        if (!res.ok) {
          throw new Error(`Search request failed (${res.status})`);
        }
        const data = (await res.json()) as PublicProfessionalSearchResponse;
        if (!controller.signal.aborted) {
          setProResults(
            Array.isArray(data.professionals) ? data.professionals : []
          );
          setTotalProCount(
            typeof data.totalCount === "number" ? data.totalCount : 0
          );
          setDetectedIntent(data.detectedIntent ?? null);
          setHighlightedIndex(0);
        }
      } catch (err) {
        if ((err as { name?: string }).name === "AbortError") return;
        if (!controller.signal.aborted) {
          setSearchError(true);
          setProResults([]);
          setTotalProCount(0);
          setDetectedIntent(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [dropdownOpen, searchQuery]);

  function formatProCategory(catName: string | undefined) {
    if (!catName || catName === "Others") {
      return pick("Specialty trade", "خصوصی سروس");
    }
    return translateCategory(catName);
  }

  function handleSelectProfessional(pro: PublicLandingProfessional) {
    setDropdownOpen(false);
    setSignInTarget({
      kind: "professional",
      professional: pro,
      query: searchQuery.trim() || undefined,
    });
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dropdownOpen) {
      skipDebounceRef.current = true;
      setDropdownOpen(true);
      return;
    }
    const targetPro = proResults[highlightedIndex] ?? proResults[0];
    if (targetPro) {
      handleSelectProfessional(targetPro);
      return;
    }
    setDropdownOpen(false);
    setSignInTarget({
      kind: "search",
      query: searchQuery.trim() || translateCategory(activeCategory.name),
      totalCount: totalProCount,
    });
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIndex(0);
        return;
      }
      setHighlightedIndex((prev) =>
        proResults.length > 0 ? (prev + 1) % proResults.length : 0
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!dropdownOpen) {
        setDropdownOpen(true);
        setHighlightedIndex(0);
        return;
      }
      setHighlightedIndex((prev) =>
        proResults.length > 0
          ? (prev - 1 + proResults.length) % proResults.length
          : 0
      );
    } else if (event.key === "Escape") {
      setDropdownOpen(false);
    }
  }

  if (isLoggedIn) {
    return null;
  }

  const topTasksSummary = activeCategoryContent.tasks.slice(0, 3).join(" · ");
  const trimmedQuery = searchQuery.trim();

  let dropdownStatusText = "";
  if (!searchError && proResults.length > 0) {
    if (!trimmedQuery) {
      dropdownStatusText = pick(
        `Top professionals in ${siteConfig.city}`,
        `${city} کے بہترین ماہرین`
      );
    } else if (detectedIntent) {
      dropdownStatusText = `${formatProCategory(detectedIntent)} · ${totalProCount}`;
    } else {
      dropdownStatusText = pick(
        `${totalProCount} ${
          totalProCount === 1 ? "professional" : "professionals"
        }`,
        `${totalProCount} ماہرین`
      );
    }
  }

  return (
    <div className="landing-page">
      <main id="main">
        {/* MINIMALIST CENTERED HERO + LIVE PRO SEARCH + CATEGORY STRIP */}
        <section className="tr-hero">
          {/* Subtle decorative edge shapes */}
          <svg
            className="tr-hero-decor-left"
            viewBox="0 0 280 340"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M-30,0 C45,0 120,65 135,145 C150,225 75,305 -20,315 Z"
              fill="var(--brand-soft)"
            />
            <circle
              cx="65"
              cy="245"
              r="78"
              fill="var(--secondary-soft)"
              opacity="0.85"
            />
          </svg>

          <svg
            className="tr-hero-decor-right"
            viewBox="0 0 320 260"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M80,-20 C145,-10 260,30 330,110 L330,0 Z"
              fill="var(--brand-soft)"
            />
            <path
              d="M150,20 C210,15 280,65 325,135 C340,165 310,200 260,190 C190,175 110,95 150,20 Z"
              fill="var(--accent-soft)"
              opacity="0.9"
            />
            <circle
              cx="235"
              cy="86"
              r="24"
              stroke="var(--accent)"
              strokeWidth="6"
              opacity="0.7"
            />
          </svg>

          <div className="tr-hero-dots" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <span key={idx} />
            ))}
          </div>

          <div className="container tr-hero-inner">
            <RevealText
              as="h1"
              mode="words"
              trigger="intro"
              className="tr-hero-title"
            >
              {pick("Find the right ", "ہر کام کے لیے درست اور قابلِ اعتماد ")}
              <span className="hero-highlight">
                {pick("professional", "ماہر")}
              </span>{" "}
              {pick("for every job.", "آسانی سے تلاش کریں۔")}
            </RevealText>

            <RevealText
              as="p"
              mode="block"
              trigger="intro"
              delay={120}
              className="tr-hero-desc"
            >
              {pick(
                `Describe what needs fixing at home and receive custom offers from local electricians, plumbers, AC technicians and painters in ${siteConfig.city}.`,
                `گھر میں جو کام کروانا ہے اس کی تفصیل لکھیں اور ${city} کے مقامی الیکٹریشن، پلمبر، اے سی ٹیکنیشن اور پینٹرز سے واضح پیشکشیں حاصل کریں۔`
              )}
            </RevealText>

            {/* Interactive Pill Search Bar showing Top 5 Matching Professionals + Total Count */}
            <div className="tr-search-wrap" ref={searchWrapRef}>
              <form
                className={`tr-search-bar ${dropdownOpen ? "is-open" : ""}`}
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label={pick(
                  "Search local professionals",
                  "مقامی ماہرین تلاش کریں"
                )}
              >
                <button
                  type="submit"
                  className="tr-search-submit"
                  aria-label={t("common.search")}
                >
                  <Search className="h-5 w-5" aria-hidden="true" />
                </button>

                <input
                  ref={searchInputRef}
                  type="text"
                  className="tr-search-input"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setDropdownOpen(true);
                    setHighlightedIndex(0);
                  }}
                  onFocus={() => setDropdownOpen(true)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder={pick(
                    "What do you need help with?",
                    "آپ کو کس کام میں مدد چاہیے؟"
                  )}
                  aria-label={pick(
                    "What do you need help with?",
                    "آپ کو کس کام میں مدد چاہیے؟"
                  )}
                  role="combobox"
                  aria-expanded={dropdownOpen}
                  aria-controls="landing-search-results"
                  aria-autocomplete="list"
                  autoComplete="off"
                />

                {searchQuery.length > 0 && (
                  <button
                    type="button"
                    className="tr-search-clear"
                    onClick={() => {
                      skipDebounceRef.current = true;
                      setSearchQuery("");
                      setHighlightedIndex(0);
                      setDropdownOpen(true);
                      searchInputRef.current?.focus();
                    }}
                    aria-label={pick("Clear search", "تلاش صاف کریں")}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </form>

              {dropdownOpen && (
                <div
                  id="landing-search-results"
                  className="tr-search-dropdown"
                  role="listbox"
                  aria-label={pick("Matching professionals", "متعلقہ ماہرین")}
                >
                  {!searchError && proResults.length > 0 && (
                    <div className="tr-search-dropdown-header">
                      {dropdownStatusText}
                    </div>
                  )}

                  {searchError ? (
                    <div className="tr-search-empty">
                      <p>
                        {pick(
                          "Could not load professionals right now.",
                          "اس وقت ماہرین کی فہرست لوڈ نہیں ہو سکی۔"
                        )}
                      </p>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          setDropdownOpen(false);
                          setSignInTarget({
                            kind: "search",
                            query:
                              trimmedQuery ||
                              translateCategory(activeCategory.name),
                          });
                        }}
                      >
                        <span>
                          {pick(
                            "Sign in to browse all professionals",
                            "تمام ماہرین دیکھنے کے لیے سائن ان کریں"
                          )}
                        </span>
                        <ArrowRight
                          className="rtl-flip h-4 w-4"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  ) : searchLoading && proResults.length === 0 ? (
                    <div className="tr-search-loading">
                      {pick("Searching...", "تلاش جاری ہے...")}
                    </div>
                  ) : proResults.length === 0 ? (
                    <div className="tr-search-empty">
                      <p>
                        {pick(
                          `No matching professionals found for "${trimmedQuery}".`,
                          `"${trimmedQuery}" کے لیے کوئی متعلقہ ماہر نہیں ملا۔`
                        )}
                      </p>
                      <button
                        type="button"
                        className="text-link"
                        onClick={() => {
                          setDropdownOpen(false);
                          setSignInTarget({
                            kind: "search",
                            query: trimmedQuery,
                            totalCount: 0,
                          });
                        }}
                      >
                        <span>
                          {pick(
                            "Sign in to post a custom job",
                            "حسبِ ضرورت کام پوسٹ کرنے کے لیے سائن ان کریں"
                          )}
                        </span>
                        <ArrowRight
                          className="rtl-flip h-4 w-4"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  ) : (
                    <>
                      {proResults.map((pro, idx) => {
                        const isActive = idx === highlightedIndex;
                        const nameSegments = splitHighlightSegments(
                          pro.full_name,
                          searchQuery
                        );
                        const primaryCat = formatProCategory(
                          pro.category_names[0]
                        );
                        const primaryArea = pro.area_names[0] ?? "";

                        return (
                          <button
                            key={pro.profile_id}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            className={`tr-search-option tr-pro-option ${
                              isActive ? "is-active" : ""
                            }`}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onClick={() => handleSelectProfessional(pro)}
                          >
                            <Image
                              src={pro.image_url}
                              alt={pro.full_name}
                              width={36}
                              height={36}
                              sizes="36px"
                              quality={72}
                              unoptimized={pro.image_url.startsWith("http")}
                              className="tr-pro-avatar"
                            />

                            <span className="tr-pro-main">
                              <span className="tr-search-option-label">
                                {nameSegments.map((seg, sIdx) =>
                                  seg.match ? (
                                    <strong key={sIdx}>{seg.text}</strong>
                                  ) : (
                                    <span key={sIdx}>{seg.text}</span>
                                  )
                                )}
                              </span>

                              <span className="tr-pro-meta">
                                {primaryArea
                                  ? `${primaryCat} · ${primaryArea}`
                                  : primaryCat}
                              </span>
                            </span>

                            {pro.rating_count > 0 &&
                              pro.avg_rating !== null && (
                                <span className="tr-pro-right">
                                  <span className="tr-pro-rating">
                                    <Star
                                      className="tr-pro-star h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    <span>{pro.avg_rating.toFixed(1)}</span>
                                  </span>
                                </span>
                              )}
                          </button>
                        );
                      })}

                      {totalProCount > 5 && (
                        <div className="tr-search-dropdown-footer-wrap">
                          <button
                            type="button"
                            className="tr-search-dropdown-footer"
                            onClick={() => {
                              setDropdownOpen(false);
                              setSignInTarget({
                                kind: "search",
                                query:
                                  trimmedQuery ||
                                  pick("All professionals", "تمام ماہرین"),
                                totalCount: totalProCount,
                              });
                            }}
                          >
                            <span>
                              {pick(
                                `See all ${totalProCount} professionals`,
                                `تمام ${totalProCount} ماہرین دیکھیں`
                              )}
                            </span>
                            <ArrowRight
                              className="rtl-flip h-4 w-4"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Popular Queries */}
            <div className="tr-hero-subrow">
              <RevealBlock
                trigger="intro"
                delay={200}
                className="tr-hero-popular"
              >
                <span>{t("landing.popularLabel")}</span>
                {popularQueries.map((label) => (
                  <button
                    type="button"
                    key={label}
                    className="popular-chip"
                    onClick={() => {
                      skipDebounceRef.current = true;
                      setSearchQuery(label);
                      setHighlightedIndex(0);
                      setDropdownOpen(true);
                      searchInputRef.current?.focus();
                    }}
                  >
                    {label}
                  </button>
                ))}
              </RevealBlock>
            </div>

            {/* 8-Item Horizontal Category Icon Strip */}
            <div className="tr-category-strip-wrap">
              <div
                className="tr-category-strip"
                role="tablist"
                aria-label={pick("Service categories", "سروس کیٹیگریز")}
              >
                {siteConfig.categories.map((cat) => {
                  const isActive = cat.slug === activeCategory.slug;
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-controls="landing-showcase-panel"
                      className={`tr-category-tab ${isActive ? "is-active" : ""}`}
                      onClick={() => setActiveSlug(cat.slug)}
                    >
                      <span
                        className={`tr-category-tab-icon ${
                          isActive ? `tile-hue-${cat.tileHue}` : ""
                        }`}
                      >
                        <CategoryIcon
                          iconKey={cat.iconKey}
                          className="h-5 w-5"
                        />
                      </span>
                      <span className="tr-category-tab-label">
                        {translateCategory(cat.name)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* BIG PICTURE SHOWCASE CARD (Changes on Category Tab Click Only) */}
        <section
          id="landing-showcase-panel"
          className="tr-showcase-section"
          aria-label={pick("Featured service showcase", "نمایاں سروس شوکیس")}
        >
          <div className="container">
            <RevealBlock
              trigger="intro"
              fadeOnly
              delay={120}
              className={`tr-showcase-frame tr-showcase-tone-${activeCategory.tileHue}`}
            >
              <div className="tr-showcase-photo">
                <Image
                  key={activeCategory.slug}
                  src={
                    SHOWCASE_IMAGE_BY_SLUG[activeCategory.slug] ??
                    activeCategory.image
                  }
                  alt={activeCategory.imageAlt}
                  fill
                  priority
                  quality={72}
                  sizes="(max-width: 960px) 92vw, 880px"
                  className="tr-showcase-img-layer is-active"
                />
              </div>

              <div className="tr-showcase-card">
                <div className="tr-showcase-card-top">
                  <span
                    className={`tr-showcase-badge tile-hue-${activeCategory.tileHue}`}
                  >
                    <CategoryIcon
                      iconKey={activeCategory.iconKey}
                      className="h-4 w-4"
                    />
                  </span>
                  <h2>{translateCategory(activeCategory.name)}</h2>
                </div>

                <ul className="tr-showcase-bullets">
                  <li>
                    <Check
                      className="tr-showcase-check h-4 w-4"
                      aria-hidden="true"
                    />
                    <span>{activeCategoryContent.overview}</span>
                  </li>
                  <li>
                    <Check
                      className="tr-showcase-check h-4 w-4"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>
                        {pick("Popular requests:", "مقبول کام:")}
                      </strong>{" "}
                      {topTasksSummary}
                    </span>
                  </li>
                </ul>

                <div className="tr-showcase-card-footer">
                  <button
                    type="button"
                    className="text-link"
                    onClick={() =>
                      setSignInTarget({
                        kind: "category",
                        label: translateCategory(activeCategory.name),
                        categoryName: activeCategory.name,
                        iconKey: activeCategory.iconKey,
                        tileHue: activeCategory.tileHue,
                      })
                    }
                  >
                    <span>
                      {pick(
                        "Browse pros & request quotes",
                        "ماہرین دیکھیں اور کوٹیشن حاصل کریں"
                      )}
                    </span>
                    <ArrowRight
                      className="rtl-flip h-4 w-4"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </RevealBlock>
          </div>
        </section>

        {/* POPULAR SERVICES IN LAHORE */}
        <section id="services" className="section section-white cv-auto">
          <div className="container">
            <div className="section-heading">
              <div>
                <RevealText
                  as="span"
                  mode="block"
                  trigger="view"
                  className="eyebrow"
                >
                  {pick("Explore Services", "خدمات دریافت کریں")}
                </RevealText>
                <RevealText as="h2" mode="words" trigger="view">
                  {pick(
                    `Popular services in ${siteConfig.city}`,
                    `${city} میں مقبول خدمات`
                  )}
                </RevealText>
              </div>
              <Link className="text-link" href="/services">
                {pick(
                  `View all ${siteConfig.categories.length} services`,
                  `تمام ${siteConfig.categories.length} خدمات دیکھیں`
                )}{" "}
                <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <RevealGroup
              trigger="view"
              stagger={60}
              className="tr-projects-grid"
            >
              {popularServices.map((category) => {
                const imgSrc =
                  SHOWCASE_IMAGE_BY_SLUG[category.slug] ?? category.image;
                return (
                  <Link
                    key={category.slug}
                    href={category.href}
                    className="tr-project-card h-full"
                  >
                    <div className="tr-project-media">
                      <Image
                        src={imgSrc}
                        alt={category.imageAlt}
                        fill
                        quality={72}
                        sizes="(max-width: 640px) 44vw, (max-width: 960px) 46vw, 390px"
                      />
                    </div>
                    <div className="tr-project-body">
                      <div className="tr-project-head">
                        <span
                          className={`tr-project-icon tile-hue-${category.tileHue}`}
                        >
                          <CategoryIcon
                            iconKey={category.iconKey}
                            className="h-4 w-4"
                          />
                        </span>
                        <h3>{translateCategory(category.name)}</h3>
                      </div>
                      <p>{t("category.localProfessionals")}</p>
                      <span className="service-link">
                        {pick("Explore service", "تفصیلات دیکھیں")}{" "}
                        <ArrowRight
                          className="service-link-arrow rtl-flip h-4 w-4"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </RevealGroup>
          </div>
        </section>

        {/* TRUST SECTION (Open Typographic 3-Column Rhythm) */}
        <section id="trust" className="section section-white tr-trust-section cv-auto">
          <div className="container">
            <RevealText
              as="span"
              mode="block"
              trigger="view"
              className="eyebrow"
            >
              {t("landing.trustEyebrow")}
            </RevealText>
            <RevealText as="h2" mode="words" trigger="view">
              {pick(
                "What to expect when you hire",
                "خدمات حاصل کرتے وقت آپ کیا توقع رکھ سکتے ہیں"
              )}
            </RevealText>

            <RevealGroup
              trigger="view"
              stagger={60}
              className="tr-trust-grid"
            >
              {trustItems.map((item) => (
                <article key={item.title} className="tr-trust-item">
                  <span className={`icon-tile ${item.tileHue}`}>
                    <item.IconComponent
                      className="h-5 w-5"
                      aria-hidden="true"
                    />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </article>
              ))}
            </RevealGroup>
          </div>
        </section>

        {/* HOW PROLINK WORKS (Cream Showcase with Overlapping Card & All 4 Steps) */}
        <section
          id="how-it-works"
          className="section section-cream tr-how-section cv-auto"
        >
          <svg
            className="tr-how-decor-right"
            viewBox="0 0 220 320"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M170,20 C90,15 35,75 40,155 C45,235 120,295 220,285 L220,20 Z"
              fill="var(--brand-soft)"
              opacity="0.85"
            />
            <circle
              cx="145"
              cy="225"
              r="64"
              fill="var(--secondary-soft)"
              opacity="0.8"
            />
          </svg>

          <div className="container">
            <div className="tr-how-stage">
              <RevealBlock trigger="view" fadeOnly className="tr-how-photo">
                <Image
                  src="/images/home-hero.webp"
                  alt={pick(
                    "Electrician in a dark t-shirt using a cordless driver to wire an indoor circuit breaker distribution panel",
                    "الیکٹریشن سرکٹ بریکر پینل کی وائرنگ درست کرتے ہوئے"
                  )}
                  fill
                  quality={72}
                  sizes="(max-width: 960px) 92vw, 760px"
                />
              </RevealBlock>

              <div className="tr-how-card">
                <RevealText as="h2" mode="words" trigger="view">
                  {t("landing.howEyebrow")}
                </RevealText>
                <RevealText
                  as="p"
                  mode="block"
                  trigger="view"
                  delay={80}
                  className="tr-how-intro"
                >
                  {pick(
                    "From posting a household repair to choosing an offer, in four clear steps.",
                    "گھریلو مرمت کا کام پوسٹ کرنے سے پیشکش منتخب کرنے تک، چار آسان مراحل میں۔"
                  )}
                </RevealText>

                <ol className="tr-how-list">
                  {steps.map((step, idx) => (
                    <RevealBlock
                      as="li"
                      key={step.number}
                      trigger="view"
                      delay={Math.min(idx, 5) * 60}
                      className="tr-how-item"
                    >
                      <span className={`tr-how-badge ${step.hueClass}`}>
                        {step.number}
                      </span>
                      <div>
                        <h3>{step.title}</h3>
                        <p>{step.description}</p>
                      </div>
                    </RevealBlock>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING EDITORIAL DUAL-TRACK BAND */}
        <section className="closing-band cv-auto">
          <div className="container">
            <div
              className={`closing-split${
                showProCta ? "" : " closing-split--single"
              }`}
            >
              <div className="closing-track closing-track--homeowner">
                <div className="closing-track-kicker">
                  <span className="icon-tile tile-hue-cobalt closing-track-icon">
                    <ClipboardList className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="closing-track-eyebrow">
                    {pick("For homeowners", "گھریلو صارفین کے لیے")}
                  </span>
                </div>
                <RevealText as="h2" mode="words" trigger="view">
                  {pick(
                    "Ready to get your job done?",
                    "اپنا کام کروانے کے لیے تیار ہیں؟"
                  )}
                </RevealText>
                <RevealText as="p" mode="block" trigger="view" delay={80}>
                  {pick(
                    "Post your request in minutes and compare itemised quotes from local professionals near you.",
                    "چند منٹوں میں اپنا کام پوسٹ کریں اور اپنے قریبی مقامی ماہرین کی تفصیلی پیشکشوں کا موازنہ کریں۔"
                  )}
                </RevealText>
                <div className="closing-track-actions">
                  <Link href="/dashboard/jobs/new" className="button">
                    {t("landing.postAJob")}{" "}
                    <ArrowRight
                      className="rtl-flip h-4 w-4"
                      aria-hidden="true"
                    />
                  </Link>
                  <Link href="/services" className="text-link">
                    {pick("Explore Services", "خدمات دیکھیں")}{" "}
                    <ArrowRight
                      className="rtl-flip h-4 w-4"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </div>

              {showProCta && (
                <BecomeProfessionalCta
                  variant="landing-section"
                  state={proState}
                  reviewNote={reviewNote}
                />
              )}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      {signInTarget ? (
        <LandingSignInModal
          target={signInTarget}
          onClose={() => setSignInTarget(null)}
        />
      ) : null}
    </div>
  );
}
