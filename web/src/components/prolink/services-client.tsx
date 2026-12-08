"use client";

import { useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Search } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import { RevealGroup, RevealText } from "@/components/motion";
import { siteConfig, type TradeCategory } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export const allServicesData: readonly TradeCategory[] = siteConfig.categories;

const categoryTabs = ["All", ...siteConfig.categories.map((cat) => cat.name)];

const UR_CATEGORY_DETAILS: Record<
  string,
  { overview: string; tasks: string[] }
> = {
  plumbing: {
    overview:
      "پائپ لیکیج کی مرمت، نل اور مکسر کی تبدیلی، واٹر موٹر فٹنگ، نالیوں کی صفائی اور باتھ روم سینیٹری تنصیب۔",
    tasks: [
      "پائپ لیکیج کی نشاندہی اور فٹنگ مرمت",
      "مکسر نل، شاور اور فلش ٹینک کی تبدیلی",
      "کچن اور باتھ روم کی بند نالیاں کھولنا",
      "واٹر پمپ اور اوور ہیڈ ٹینک کی پائپنگ",
      "گیزر کے ان لیٹ/آؤٹ لیٹ پلمبنگ کنکشن",
    ],
  },
  electrical: {
    overview:
      "سوئچ بورڈ مرمت، سرکٹ بریکر کی تبدیلی، پنکھوں اور لائٹس کی تنصیب، یو پی ایس وائرنگ اور فالٹ کی تشخیص۔",
    tasks: [
      "ڈسٹری بیوشن بورڈ اور سرکٹ بریکر کی مرمت",
      "وال ساکٹ، ڈمر اور سوئچ بورڈ کی تبدیلی",
      "سیلنگ فین، ایگزاسٹ فین اور لائٹس کی تنصیب",
      "یو پی ایس اور انورٹر چینج اوور وائرنگ",
      "شارٹ سرکٹ اور بار بار ٹرپنگ کا حل",
    ],
  },
  painting: {
    overview:
      "کمروں کی اندرونی پینٹنگ، وال پٹی اور سطح کی تیاری، سیم کے دھبوں کی مرمت، چھتوں اور دروازوں پر انیمل پینٹ۔",
    tasks: [
      "ایک کمرے یا پورے گھر کی اندرونی پینٹنگ",
      "وال پٹی، رگڑائی اور پرائمر کی تیاری",
      "چھت کا پینٹ اور نمی کے داغ ٹھیک کرنا",
      "لکڑی کے دروازوں اور کھڑکیوں کی پالش یا انیمل",
      "بیرونی دیواروں اور لوہے کے گیٹ پر ویدر پروف پینٹ",
    ],
  },
  carpentry: {
    overview:
      "دروازوں کے لاک اور قبضوں کی درستگی، الماری اور کچن کیبنٹ کی مرمت، شیلف لگانا اور گھریلو لکڑی کا کام۔",
    tasks: [
      "دروازے کی سیٹنگ، چٹخنی اور لاک کی تبدیلی",
      "کچن کیبنٹ کے قبضے اور دراز چینل کی مرمت",
      "الماری کی شیلف اور سلائیڈنگ دروازوں کی ایڈجسٹمنٹ",
      "بیڈ، میز اور لکڑی کی کرسیوں کی مضبوطی و مرمت",
      "دیوار پر لکڑی کی شیلف اور پردہ راڈز لگانا",
    ],
  },
  "ac-repair-and-installation": {
    overview:
      "اسپلٹ اے سی کی سروس، کولنگ کی جانچ، گیس لیکیج چیک، ڈرین لائن کی صفائی اور انڈور/آؤٹ ڈور یونٹ کی تنصیب۔",
    tasks: [
      "اسپلٹ اے سی کے انڈور کوائل اور فلٹر کی سروس",
      "کولنگ چیک اور گیس لیکیج کا معائنہ",
      "انڈور اور آؤٹ ڈور یونٹ لگانا یا اتارنا",
      "پانی ٹپکنے اور ڈرین پائپ کی صفائی",
      "تھرموسٹیٹ، کیپیسٹر اور فین موٹر کی مرمت",
    ],
  },
  masonry: {
    overview:
      "اینٹوں کی چنائی و مرمت، دیواروں کا پلستر، فرش اور باتھ روم کی ٹائلیں لگانا، گراؤٹنگ اور چھوٹے تعمیراتی کام۔",
    tasks: [
      "چنائی اور دیواروں کی مرمت",
      "اندرونی و بیرونی سیمنٹ پلستر کی مرمت",
      "فرش، کچن اور باتھ روم کی ٹائلز کی تبدیلی",
      "ٹائلز کی ری گراؤٹنگ اور چوکھٹ سیٹنگ",
      "صحن اور ڈرائیو وے کے پیورز ہموار کرنا",
    ],
  },
  "home-cleaning": {
    overview:
      "کچن اور باتھ روم کی گہری صفائی، نئے گھر یا پینٹ کے بعد صفائی، فرش دھونا، شیشے صاف کرنا اور صوفہ کیئر۔",
    tasks: [
      "پورے گھر یا اپارٹمنٹ کے کمروں کی مکمل صفائی",
      "کچن کاؤنٹر، چولہے اور کیبنٹس سے چکنائی کی صفائی",
      "باتھ روم ٹائلز، سنک اور نلوں کی گہری صفائی",
      "منتقلی یا پینٹنگ کے بعد مکمل صفائی",
      "کھڑکیوں کے شیشے، گرلز اور بالکونی کی دھلائی",
    ],
  },
  "appliance-repair": {
    overview:
      "واشنگ مشین، فریج، مائیکروویو اوون، واٹر ڈسپنسر اور گیس چولہوں کی خرابی کی تشخیص اور پرزوں کی تبدیلی۔",
    tasks: [
      "آٹومیٹک اور سیمی آٹومیٹک واشنگ مشین کی مرمت",
      "فریج اور ڈیپ فریزر کی کولنگ مرمت",
      "مائیکروویو اوون ہیٹنگ اور پلیٹ کی خرابی",
      "واٹر ڈسپنسر تھرموسٹیٹ اور نل کی تبدیلی",
      "کچن رینج ہڈ اور گیس چولہے کی سروس",
    ],
  },
};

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
                "Search by trade or household task (e.g. pipe leak, breaker, AC, brick...)",
                "خدمت یا گھریلو کام تلاش کریں (مثلاً پائپ لیکیج، بریکر، اے سی، پینٹ)..."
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
            {filteredServices.map((service) => {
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
                      sizes="(max-width: 720px) 100vw, (max-width: 1080px) 50vw, 33vw"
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
            <Link href="/dashboard/jobs/new" className="button outline">
              {t("landing.postAJob")}{" "}
              <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/contact" className="button outline">
              {pick("Ask a Question", "سوال پوچھیں")}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
