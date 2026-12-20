"use client";

import { useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Search } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { RevealGroup, RevealText } from "@/components/motion";
import { siteConfig, type TradeCategory } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { UR_CATEGORY_DETAILS } from "@/lib/public/landing-search";

export const allServicesData: readonly TradeCategory[] = siteConfig.categories;

const categoryTabs = ["All", ...siteConfig.categories.map((cat) => cat.name)];

export function ServicesClient() {
  const { lang, t, pick, translateCategory } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const city = t("common.city");

  const filteredServices = useMemo(() => {
    return allServicesData.filter((service) => {
      const matchesCategory =
        selectedCategory === "All" || service.name === selectedCategory;

      const q = searchQuery.toLowerCase().trim();
      if (!q) return matchesCategory;

      const urDetail = UR_CATEGORY_DETAILS[service.slug];
      const localizedName = translateCategory(service.name).toLowerCase();
      const matchesName =
        service.name.toLowerCase().includes(q) || localizedName.includes(q);
      const matchesDesc =
        service.overview.toLowerCase().includes(q) ||
        Boolean(urDetail?.overview.toLowerCase().includes(q));
      const matchesTasks =
        service.tasks.some((task) => task.toLowerCase().includes(q)) ||
        Boolean(urDetail?.tasks.some((task) => task.toLowerCase().includes(q)));

      return matchesCategory && (matchesName || matchesDesc || matchesTasks);
    });
  }, [selectedCategory, searchQuery, translateCategory]);

  return (
    <div className="services-content-wrapper">
      <section className="services-hero">
        <div className="container">
          <RevealText as="h1" mode="words" trigger="intro">
            {pick("Household Services Directory", "گھریلو خدمات کی فہرست")}
          </RevealText>
          <RevealText as="p" mode="block" trigger="intro" delay={120}>
            {pick(
              `Browse the ${siteConfig.categories.length} trade categories available in ${siteConfig.city}. Post what needs fixing and compare itemised offers from local professionals before you decide.`,
              `${city} میں دستیاب تمام ${siteConfig.categories.length} بنیادی خدمات دیکھیں۔ جو کام کروانا ہے وہ پوسٹ کریں اور فیصلہ کرنے سے پہلے مقامی ماہرین کی تفصیلی پیشکشوں کا موازنہ کریں۔`
            )}
          </RevealText>

          <div className="services-search-bar">
            <Search className="services-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="services-search-input"
              placeholder={pick(
                "Search by trade or household task...",
                "خدمت یا گھریلو کام تلاش کریں..."
              )}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("common.search")}
            />
          </div>

          <div
            className="services-category-tabs"
            role="tablist"
            aria-label={pick("Filter by trade category", "کیٹیگری کے مطابق فلٹر کریں")}
          >
            {categoryTabs.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                className={`services-tab-btn ${
                  selectedCategory === cat ? "active" : ""
                }`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat === "All" ? t("common.all") : translateCategory(cat)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="services-main-container">
        <div className="services-meta-header">
          <h2>
            {selectedCategory === "All"
              ? pick(
                  `All Trade Categories (${siteConfig.city})`,
                  `تمام سروس کیٹیگریز (${city})`
                )
              : translateCategory(selectedCategory)}
          </h2>
          <span className="services-count-tag">
            {pick(
              `Showing ${filteredServices.length} of ${allServicesData.length} categories`,
              `${allServicesData.length} میں سے ${filteredServices.length} کیٹیگریز`
            )}
          </span>
        </div>

        {filteredServices.length === 0 ? (
          <div className="services-empty-state">
            <h3>
              {pick(
                `No categories matched "${searchQuery}"`,
                `"${searchQuery}" سے کوئی کیٹیگری نہیں ملی`
              )}
            </h3>
            <p>
              {pick(
                "Try another keyword or reset the category filter to view all trades.",
                "کوئی اور لفظ آزمائیں یا تمام خدمات دیکھنے کے لیے فلٹر صاف کریں۔"
              )}
            </p>
            <button
              type="button"
              className="button small mt-4"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategory("All");
              }}
            >
              {t("common.clearFilters")}
            </button>
          </div>
        ) : (
          <RevealGroup trigger="view" stagger={80} className="services-grid-layout">
            {filteredServices.map((service, idx) => {
              const urDetail = UR_CATEGORY_DETAILS[service.slug];
              const localizedName = translateCategory(service.name);
              const overview =
                lang === "ur" && urDetail ? urDetail.overview : service.overview;
              const tasks =
                lang === "ur" && urDetail ? urDetail.tasks : service.tasks;

              return (
                <article
                  key={service.slug}
                  id={service.slug}
                  className="service-card-item"
                >
                  <div className="service-image-container">
                    <Image
                      src={service.image}
                      alt={localizedName}
                      fill
                      priority={idx < 3}
                      quality={72}
                      sizes="(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 390px"
                      className="service-card-image"
                    />
                  </div>

                  <div className="service-card-body">
                    <div className="service-card-header-row">
                      <span className={`icon-tile tile-hue-${service.tileHue}`}>
                        <CategoryIcon iconKey={service.iconKey} className="h-5 w-5" />
                      </span>
                      <div>
                        <h3 className="service-card-title">{localizedName}</h3>
                        <span className="service-card-subtitle">
                          {t("category.localProfessionals")}
                        </span>
                      </div>
                    </div>

                    <p className="service-card-desc">{overview}</p>

                    <div className="service-types-section">
                      <span className="service-types-heading">
                        {pick("Common requests", "عام درخواستیں")}
                      </span>
                      <ul className="service-types-list">
                        {tasks.map((task) => (
                          <li key={task} className="service-type-item">
                            <Check
                              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]"
                              aria-hidden="true"
                            />
                            <span>{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="service-card-footer">
                      <Link
                        href="/dashboard/jobs/new"
                        className="service-cta-btn"
                      >
                        <span>
                          {t("services.postJobInCategory", {
                            category: localizedName,
                          })}
                        </span>
                        <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </RevealGroup>
        )}

        <div className="services-help-banner">
          <div>
            <RevealText as="h3" mode="words" trigger="view">
              {pick(
                "Not sure which category fits your repair?",
                "سمجھ نہیں آ رہا آپ کا کام کس کیٹیگری میں آتا ہے؟"
              )}
            </RevealText>
            <RevealText as="p" mode="block" trigger="view" delay={80}>
              {pick(
                `Describe what needs attention when you post a job and local professionals in ${siteConfig.city} can send itemised offers for you to compare.`,
                `کام پوسٹ کرتے وقت مسئلے کی تفصیل لکھ دیں، ${city} کے مقامی ماہرین آپ کو تفصیلی پیشکشیں بھیج دیں گے۔`
              )}
            </RevealText>
          </div>
          <div className="services-help-actions">
            <Link href="/dashboard/jobs/new" className="button">
              {t("landing.postAJob")}{" "}
              <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/contact" className="text-link">
              {pick("Ask a Question", "سوال پوچھیں")}{" "}
              <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
