"use client";

import { useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  ClipboardList,
  Hammer,
  Lock,
  PaintRoller,
  ReceiptText,
  UserCheck,
  Wrench,
  Zap,
} from "lucide-react";
import { BecomeProfessionalCta } from "./become-professional-cta";
import { CategoryIcon } from "./category-icon";
import { Reveal } from "./reveal";
import { SiteFooter } from "./site-footer";
import { useNavigationAccount } from "./use-navigation-account";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function LandingPage() {
  const account = useNavigationAccount();
  const { isLoggedIn, isAdmin, proState, reviewNote } = account;
  const showProCta =
    !isAdmin &&
    (proState === "logged_out" ||
      proState === "none" ||
      proState === "rejected");
  const { t, pick, translateCategory } = useLanguage();
  const city = t("common.city");
  const popularServices = siteConfig.categories.slice(0, 6);

  const steps = [
    {
      number: "01",
      circleTone: "",
      title: pick("Post your job request", "اپنے کام کی درخواست پوسٹ کریں"),
      description: pick(
        `Choose a trade category, describe what needs attention, and share your area in ${siteConfig.city}.`,
        `سروس کیٹیگری منتخب کریں، کام کی تفصیل لکھیں اور ${city} میں اپنا علاقہ بتائیں۔`
      ),
    },
    {
      number: "02",
      circleTone: "step-circle-coral",
      title: pick("Receive custom offers", "تفصیلی پیشکشیں حاصل کریں"),
      description: pick(
        "Professionals send transparent pricing, arrival times, and inspection fees.",
        "ماہرین واضح ریٹس، آمد کا وقت اور معائنے کی فیس کے ساتھ پیشکشیں بھیجتے ہیں۔"
      ),
    },
    {
      number: "03",
      circleTone: "step-circle-saffron",
      title: pick("Compare & hire", "موازنہ کریں اور منتخب کریں"),
      description: pick(
        "Compare itemised quotes and accept the best match.",
        "تفصیلی کوٹیشنز کا موازنہ کریں اور بہترین ماہر کی پیشکش منظور کریں۔"
      ),
    },
    {
      number: "04",
      circleTone: "",
      title: pick("Track & complete job", "کام ٹریک اور مکمل کریں"),
      description: pick(
        "Coordinate directly with your hired professional until the job is done.",
        "کام مکمل ہونے تک اپنے منتخب کردہ ماہر کے ساتھ براہِ راست رابطے میں رہیں۔"
      ),
    },
  ];

  const trustItems = [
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
  ];

  const popularQueries = [
    pick("AC not cooling", "اے سی کولنگ نہیں کر رہا"),
    pick("Water tank leakage", "واٹر ٹینک لیکیج"),
    pick("UPS breaker tripping", "یو پی ایس بریکر ٹرپ ہو رہا ہے"),
  ];

  useEffect(() => {
    if (isLoggedIn) {
      window.location.replace(isAdmin ? "/admin" : "/dashboard");
    }
  }, [isLoggedIn, isAdmin]);

  if (isLoggedIn) {
    return null;
  }

  return (
    <>
      <main id="main">
        {/* HERO SECTION */}
        <section className="hero">
          <svg
            className="hero-decor-blob -top-16 -end-16 h-64 w-64 text-[var(--secondary-soft)]"
            viewBox="0 0 240 240"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M189.4,48.6C215.2,76.3,227.5,119.2,211.8,154.9C196.1,190.6,152.4,219.1,109.2,218.8C66,218.5,23.3,189.4,10.2,149.7C-2.9,110,13.6,59.7,47.4,32.7C81.2,5.7,132.3,2,163.6,20.9C173.4,26.8,181.6,40.2,189.4,48.6Z" />
          </svg>

          <div className="container hero-grid">
            <div className="hero-copy">
              <h1>
                {pick("Find the right ", "ہر کام کے لیے درست اور قابلِ اعتماد ")}
                <span className="hero-highlight">
                  {pick("professional", "ماہر")}
                  <svg
                    className="hero-highlight-svg"
                    viewBox="0 0 260 14"
                    fill="none"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 10.5C68 3.2 182 2.4 257 9.8"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>{" "}
                {pick("for every job.", "آسانی سے تلاش کریں۔")}
              </h1>

              <p className="hero-description">
                {pick(
                  `Describe what needs fixing at home and receive custom offers from local electricians, plumbers, AC technicians and painters in ${siteConfig.city}.`,
                  `گھر میں جو کام کروانا ہے اس کی تفصیل لکھیں اور ${city} کے مقامی الیکٹریشن، پلمبر، اے سی ٹیکنیشن اور پینٹرز سے واضح پیشکشیں حاصل کریں۔`
                )}
              </p>

              <div className="hero-actions">
                <Link className="button" href="/dashboard/jobs/new">
                  {t("landing.postAJob")}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
                <Link className="button outline" href="/services">
                  {pick("Explore Services", "خدمات دیکھیں")}
                </Link>
              </div>

              <div className="popular">
                <span>{t("landing.popularLabel")}</span>
                {popularQueries.map((item) => (
                  <a href="#services" key={item} className="popular-chip">
                    {item}
                  </a>
                ))}
              </div>
            </div>

            {/* Home-Service Photo Frame + Floating Trade Chips */}
            <div className="hero-stage">
              <div className="hero-offset-shape" aria-hidden="true" />

              <div className="hero-trade-chip hero-trade-chip-1">
                <span className="inline-grid h-6 w-6 place-items-center rounded-full tile-hue-sky">
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>{translateCategory("Plumbing")}</span>
              </div>

              <div className="hero-trade-chip hero-trade-chip-2">
                <span className="inline-grid h-6 w-6 place-items-center rounded-full tile-hue-saffron">
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>{translateCategory("Electrical")}</span>
              </div>

              <div className="hero-trade-chip hero-trade-chip-3">
                <span className="inline-grid h-6 w-6 place-items-center rounded-full tile-hue-cobalt">
                  <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>{translateCategory("Carpentry")}</span>
              </div>

              <div className="hero-trade-chip hero-trade-chip-4">
                <span className="inline-grid h-6 w-6 place-items-center rounded-full tile-hue-coral">
                  <PaintRoller className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <span>{translateCategory("Painting")}</span>
              </div>

              <div className="hero-visual">
                <Image
                  src="/images/home-hero.webp"
                  alt={pick(
                    "Electrician in a dark t-shirt using a cordless driver to wire an indoor circuit breaker distribution panel",
                    "الیکٹریشن سرکٹ بریکر پینل کی وائرنگ درست کرتے ہوئے"
                  )}
                  fill
                  preload
                  sizes="(max-width: 960px) 92vw, 42vw"
                />
              </div>
            </div>
          </div>
        </section>

        {/* POPULAR SERVICES */}
        <section id="services" className="section section-white">
          <div className="container">
            <Reveal>
              <div className="section-heading">
                <div>
                  <span className="eyebrow">
                    {pick("Explore Services", "خدمات دریافت کریں")}
                  </span>
                  <h2>
                    {pick(
                      `Popular services in ${siteConfig.city}`,
                      `${city} میں مقبول خدمات`
                    )}
                  </h2>
                </div>
                <Link className="text-link" href="/services">
                  {pick(
                    `View all ${siteConfig.categories.length} services`,
                    `تمام ${siteConfig.categories.length} خدمات دیکھیں`
                  )}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </Reveal>

            <div className="service-grid">
              {popularServices.map((category, idx) => (
                <Reveal key={category.slug} delayMs={idx * 40}>
                  <Link href={category.href} className="service-card h-full">
                    <div>
                      <span className={`icon-tile tile-hue-${category.tileHue}`}>
                        <CategoryIcon iconKey={category.iconKey} className="h-5 w-5" />
                      </span>
                      <h3>{translateCategory(category.name)}</h3>
                      <p>{t("category.localProfessionals")}</p>
                    </div>
                    <span className="service-link">
                      {pick("Explore service", "تفصیلات دیکھیں")}{" "}
                      <ArrowRight
                        className="service-link-arrow rtl-flip h-4 w-4"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Gentle Curved Section Divider */}
        <div className="section-curve bg-[var(--surface-white)]" aria-hidden="true">
          <svg viewBox="0 0 1440 56" preserveAspectRatio="none">
            <path
              d="M0,12 C360,58 1080,-8 1440,36 L1440,56 L0,56 Z"
              fill="var(--surface-cream)"
            />
          </svg>
        </div>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="section section-cream">
          <div className="container">
            <Reveal>
              <h2>{t("landing.howEyebrow")}</h2>
              <p className="section-intro">
                {pick(
                  "From posting a household repair to choosing an offer, in four clear steps.",
                  "گھریلو مرمت کا کام پوسٹ کرنے سے پیشکش منتخب کرنے تک، چار آسان مراحل میں۔"
                )}
              </p>
            </Reveal>

            <div className="steps-grid">
              <div className="steps-connector-line" aria-hidden="true" />

              {steps.map((step, i) => (
                <Reveal key={step.number} delayMs={i * 45}>
                  <article className="step-card h-full">
                    <span className={`step-circle ${step.circleTone}`.trim()}>
                      {step.number}
                    </span>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Gentle Curved Section Divider */}
        <div className="section-curve bg-[var(--surface-cream)]" aria-hidden="true">
          <svg viewBox="0 0 1440 56" preserveAspectRatio="none">
            <path
              d="M0,38 C420,-6 980,58 1440,14 L1440,56 L0,56 Z"
              fill="var(--surface-blush)"
            />
          </svg>
        </div>

        {/* TRUST SECTION */}
        <section id="trust" className="section section-blush">
          <div className="container">
            <Reveal>
              <h2>
                {pick(
                  "What to expect when you hire",
                  "خدمات حاصل کرتے وقت آپ کیا توقع رکھ سکتے ہیں"
                )}
              </h2>
            </Reveal>

            <div className="feature-grid">
              {trustItems.map((item, idx) => (
                <Reveal key={item.title} delayMs={idx * 50}>
                  <article className="feature-card h-full">
                    <span className={`icon-tile ${item.tileHue}`}>
                      <item.IconComponent className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </article>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Gentle Curved Section Divider */}
        <div className="section-curve bg-[var(--surface-blush)]" aria-hidden="true">
          <svg viewBox="0 0 1440 56" preserveAspectRatio="none">
            <path
              d="M0,16 C400,56 1040,-6 1440,34 L1440,56 L0,56 Z"
              fill="var(--surface-white)"
            />
          </svg>
        </div>

        {/* CLOSING EDITORIAL DUAL-TRACK BAND (no boxed banners) */}
        <section className="closing-band">
          <div className="container">
            <div
              className={`closing-split${showProCta ? "" : " closing-split--single"}`}
            >
              <Reveal>
                <div className="closing-track closing-track--homeowner">
                  <div className="closing-track-kicker">
                    <span className="icon-tile tile-hue-cobalt closing-track-icon">
                      <ClipboardList className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="closing-track-eyebrow">
                      {pick("For homeowners", "گھریلو صارفین کے لیے")}
                    </span>
                  </div>
                  <h2>
                    {pick(
                      "Ready to get your job done?",
                      "اپنا کام کروانے کے لیے تیار ہیں؟"
                    )}
                  </h2>
                  <p>
                    {pick(
                      "Post your request in minutes and compare itemised quotes from local professionals near you.",
                      "چند منٹوں میں اپنا کام پوسٹ کریں اور اپنے قریبی مقامی ماہرین کی تفصیلی پیشکشوں کا موازنہ کریں۔"
                    )}
                  </p>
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
              </Reveal>

              {showProCta && (
                <Reveal delayMs={70}>
                  <BecomeProfessionalCta
                    variant="landing-section"
                    state={proState}
                    reviewNote={reviewNote}
                  />
                </Reveal>
              )}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
