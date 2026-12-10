"use client";

import Link from "next/link";
import {
  ArrowRight,
  Clock,
  FileText,
  Layers,
  Lock,
  Mail,
  MapPin,
  ReceiptText,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Wrench,
} from "lucide-react";
import { RevealBlock, RevealGroup, RevealText } from "@/components/motion";
import { SiteFooter } from "@/components/prolink/site-footer";
import { ContactForm } from "@/components/prolink/contact-form";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function AboutPageView() {
  const { t, pick } = useLanguage();
  const city = t("common.city");

  const honestFacts = [
    {
      label: pick(`Pilot city: ${siteConfig.city}`, `فعال شہر: ${city}`),
      detail: pick(
        "Focused on neighbourhood-to-neighbourhood home maintenance in our active pilot hub.",
        "ہمارے فعال شہر میں علاقہ بہ علاقہ گھریلو مرمت و خدمات پر توجہ مرکوز ہے۔"
      ),
      tileHue: "tile-hue-cobalt",
      IconComponent: MapPin,
    },
    {
      label: pick("Offers you can compare", "قابلِ موازنہ تفصیلی پیشکشیں"),
      detail: pick(
        "Review itemised quotes, inspection fees, and estimated arrival times before choosing.",
        "انتخاب سے پہلے تفصیلی ریٹس، معائنہ فیس اور آمد کا اندازاً وقت دیکھیں۔"
      ),
      tileHue: "tile-hue-saffron",
      IconComponent: SlidersHorizontal,
    },
    {
      label: pick(
        "Phone numbers stay private until you accept",
        "منظوری تک آپ کا فون نمبر پوشیدہ رہتا ہے"
      ),
      detail: pick(
        "Your contact number is revealed only to the professional whose offer you accept.",
        "آپ کا رابطہ نمبر صرف اسی پروفیشنل کو دکھایا جاتا ہے جس کی پیشکش آپ منظور کریں۔"
      ),
      tileHue: "tile-hue-sage",
      IconComponent: Lock,
    },
  ];

  const coreValues = [
    {
      title: pick("Reviewed before they work", "کام سے پہلے ٹیم کا جائزہ"),
      description: pick(
        "Professionals submit an application and are reviewed by our team before they can send offers to homeowners on ProLink.",
        "پروفیشنلز درخواست جمع کراتے ہیں اور ہماری ٹیم کے جائزے کے بعد ہی ProLink پر پیشکشیں بھیج سکتے ہیں۔"
      ),
      tileHue: "tile-hue-cobalt",
      IconComponent: UserCheck,
    },
    {
      title: pick("Complete Transparency", "مکمل شفافیت"),
      description: pick(
        "Clear, upfront itemised quotes and inspection fees help remove guesswork from hiring local technicians and tradespeople.",
        "واضح اور تفصیلی کوٹیشنز اور معائنہ فیس سے اندازوں اور غیر واضح قیمتوں کا خاتمہ ہوتا ہے۔"
      ),
      tileHue: "tile-hue-saffron",
      IconComponent: ReceiptText,
    },
    {
      title: pick("Supporting Local Trades", "مقامی ہنر مندوں کی حوصلہ افزائی"),
      description: pick(
        "We give electricians, plumbers, painters, carpenters, and technicians a direct way to connect with nearby households.",
        "ہم الیکٹریشن، پلمبر، پینٹر، کارپینٹر اور ٹیکنیشنز کو قریبی گھرانوں سے براہِ راست جڑنے کا موقع فراہم کرتے ہیں۔"
      ),
      tileHue: "tile-hue-sky",
      IconComponent: Wrench,
    },
  ];

  return (
    <div className="about-page">
      <main id="main">
        <section className="about-hero">
          <div className="container">
            <RevealText as="h1" mode="words" trigger="intro">
              {pick(`About ${siteConfig.name}`, `${siteConfig.name} کے بارے میں`)}
            </RevealText>
            <RevealText as="p" mode="block" trigger="intro" delay={120}>
              {pick(
                `Connecting households in ${siteConfig.city} with local skilled professionals through clear offers, private contact sharing, and straightforward coordination.`,
                `${city} کے گھرانوں کو واضح پیشکشوں، محفوظ رابطے اور آسان رابطہ کاری کے ذریعے مقامی ہنر مند ماہرین سے جوڑنا۔`
              )}
            </RevealText>
          </div>
        </section>

        <section className="about-story-section">
          <div className="about-main-container">
            <div className="about-story-grid">
              <div className="about-story-copy">
                <span className="eyebrow">
                  {pick("Why We Built ProLink", "ہم نے ProLink کیوں بنایا")}
                </span>
                <RevealText as="h2" mode="words" trigger="view">
                  {pick(
                    "A clearer way to find and hire local tradespeople",
                    "مقامی ہنر مند ماہرین تلاش کرنے کا ایک شفاف طریقہ"
                  )}
                </RevealText>
                <RevealText as="p" mode="block" trigger="view" delay={60}>
                  {pick(
                    "Finding an electrician, plumber, painter, or AC technician often means calling through old phone numbers, waiting without updates, and negotiating unclear prices at the door.",
                    "الیکٹریشن، پلمبر، پینٹر یا اے سی ٹیکنیشن ڈھونڈنے کے لیے اکثر پرانے نمبروں پر کالز، بے یقینی کا انتظار اور موقع پر ریٹس کی بحث کا سامنا کرنا پڑتا ہے۔"
                  )}
                </RevealText>
                <RevealText as="p" mode="block" trigger="view" delay={120}>
                  {pick(
                    `${siteConfig.name} is a university semester project built to make everyday home maintenance more structured in ${siteConfig.city}. Customers describe their repair and compare itemised offers from local professionals, while tradespeople reach nearby jobs without middlemen.`,
                    `${siteConfig.name} ایک یونیورسٹی سمسٹر پروجیکٹ ہے جو ${city} میں روزمرہ گھریلو مرمت کو منظم بنانے کے لیے تیار کیا گیا ہے۔ صارفین اپنا کام بیان کر کے مقامی ماہرین کی پیشکشوں کا موازنہ کرتے ہیں، اور ماہرین بغیر کسی درمیانی واسطے کے قریبی کام حاصل کرتے ہیں۔`
                  )}
                </RevealText>
              </div>

              <div
                className="about-facts-panel"
                aria-label={pick("How ProLink works today", "ProLink کیسے کام کرتا ہے")}
              >
                {honestFacts.map((fact, idx) => (
                  <RevealBlock
                    key={fact.label}
                    trigger="view"
                    delay={Math.min(idx, 5) * 80}
                    className="about-fact-item"
                  >
                    <span className={`icon-tile ${fact.tileHue}`}>
                      <fact.IconComponent className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <strong>{fact.label}</strong>
                      <span className="about-fact-detail">{fact.detail}</span>
                    </div>
                  </RevealBlock>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="about-values-section">
          <div className="about-main-container">
            <div className="about-values-header">
              <RevealText as="h2" mode="words" trigger="view">
                {pick(`What guides ${siteConfig.name}`, `${siteConfig.name} کے بنیادی اصول`)}
              </RevealText>
              <RevealText as="p" mode="block" trigger="view" delay={80}>
                {pick(
                  "Practical design choices focused on clear expectations for households and fair opportunity for local tradespeople.",
                  "عملی اصول جو گھرانوں کے لیے واضح توقعات اور مقامی ماہرین کے لیے منصفانہ مواقع یقینی بناتے ہیں۔"
                )}
              </RevealText>
            </div>

            <RevealGroup trigger="view" stagger={80} className="about-values-grid">
              {coreValues.map((val) => (
                <article key={val.title} className="about-value-card">
                  <span className={`icon-tile ${val.tileHue}`}>
                    <val.IconComponent className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3>{val.title}</h3>
                  <p>{val.description}</p>
                </article>
              ))}
            </RevealGroup>

            <div className="about-cta-banner">
              <div>
                <RevealText as="h2" mode="words" trigger="view">
                  {pick(
                    "Connect with local professionals near you.",
                    "اپنے قریبی مقامی ماہرین سے جڑیں۔"
                  )}
                </RevealText>
                <RevealText as="p" mode="block" trigger="view" delay={80}>
                  {pick(
                    `Post a household repair in ${siteConfig.city} or apply to offer your trade skills to nearby customers.`,
                    `${city} میں گھریلو مرمت کا کام پوسٹ کریں یا قریبی صارفین کو اپنی خدمات فراہم کرنے کے لیے اپلائی کریں۔`
                  )}
                </RevealText>
              </div>
              <div className="about-cta-buttons">
                <Link href="/dashboard/jobs/new" className="button">
                  {t("landing.postAJob")}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/become-professional/sign-in"
                  className="text-link"
                >
                  {t("becomePro.title")}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function FeaturesPageView() {
  const { t, pick } = useLanguage();
  const city = t("common.city");

  const platformFeatures = [
    {
      tag: pick("Simple Posting", "آسان پوسٹنگ"),
      title: pick("Structured Job Requests", "منظم کام کی درخواستیں"),
      description: pick(
        `Select a trade category, describe what needs fixing, mark urgent repairs when needed, and pick your area in ${siteConfig.city}.`,
        `سروس کیٹیگری منتخب کریں، کام کی تفصیل لکھیں، ضرورت پڑنے پر فوری نشان زد کریں اور ${city} میں اپنا علاقہ منتخب کریں۔`
      ),
      tileHue: "tile-hue-cobalt",
      IconComponent: FileText,
    },
    {
      tag: pick("Team Review", "ٹیم کا جائزہ"),
      title: pick("Reviewed Applications", "جانچ کے بعد منظوری"),
      description: pick(
        "Professionals apply with their trade categories, coverage areas, and experience and are reviewed by our team before offering services.",
        "ماہرین اپنی کیٹیگریز، سروس علاقے اور تجربے کے ساتھ درخواست دیتے ہیں اور ہماری ٹیم کے جائزے کے بعد خدمات پیش کرتے ہیں۔"
      ),
      tileHue: "tile-hue-sage",
      IconComponent: UserCheck,
    },
    {
      tag: pick("Clarity", "شفافیت"),
      title: pick("Transparent Itemised Quotes", "واضح تفصیلی پیشکشیں"),
      description: pick(
        "Compare upfront quotes showing estimated service cost, arrival window, and any inspection fee before work begins.",
        "کام شروع ہونے سے پہلے اندازاً قیمت، آمد کا وقت اور معائنہ فیس پر مشتمل واضح پیشکشوں کا موازنہ کریں۔"
      ),
      tileHue: "tile-hue-saffron",
      IconComponent: ReceiptText,
    },
    {
      tag: pick("Local Dispatch", "مقامی میچنگ"),
      title: pick("Neighbourhood Area Matching", "علاقے کے مطابق میچنگ"),
      description: pick(
        `Requests are routed to professionals who cover your sector in ${siteConfig.city}, with priority matching when you mark a job urgent.`,
        `درخواستیں ${city} میں آپ کے علاقے کے ماہرین کو بھیجی جاتی ہیں، اور فوری کاموں کو ترجیح دی جاتی ہے۔`
      ),
      tileHue: "tile-hue-sky",
      IconComponent: MapPin,
    },
    {
      tag: pick("Privacy", "پرائیویسی"),
      title: pick("Private Contact Sharing", "محفوظ رابطہ شیئرنگ"),
      description: pick(
        "Your phone number stays hidden while you review offers and is shared only with the professional whose offer you accept.",
        "پیشکشوں کا جائزہ لیتے وقت آپ کا فون نمبر پوشیدہ رہتا ہے اور صرف منتخب ماہر کے ساتھ شیئر ہوتا ہے۔"
      ),
      tileHue: "tile-hue-coral",
      IconComponent: Lock,
    },
    {
      tag: pick("Unified Account", "متحدہ اکاؤنٹ"),
      title: pick("Dual-Role Account Model", "دوہرا اکاؤنٹ سسٹم"),
      description: pick(
        "Use a single ProLink account to post household jobs as a customer or apply to offer your own trade services locally.",
        "ایک ہی ProLink اکاؤنٹ سے بطور صارف کام پوسٹ کریں یا بطور پروفیشنل اپنی مقامی خدمات پیش کریں۔"
      ),
      tileHue: "tile-hue-cobalt",
      IconComponent: Layers,
    },
  ];

  return (
    <div className="features-page">
      <main id="main">
        <section className="features-hero">
          <div className="container">
            <RevealText as="h1" mode="words" trigger="intro">
              {t("features.eyebrow")}
            </RevealText>
            <RevealText as="p" mode="block" trigger="intro" delay={120}>
              {pick(
                `See how ${siteConfig.name} connects households in ${siteConfig.city} with local electricians, plumbers, painters, carpenters, and technicians through clear quotes and private contact controls.`,
                `دیکھیں ${siteConfig.name} کس طرح ${city} کے گھرانوں کو واضح ریٹس اور محفوظ رابطے کے ساتھ مقامی الیکٹریشن، پلمبر، پینٹر، کارپینٹر اور ٹیکنیشنز سے جوڑتا ہے۔`
              )}
            </RevealText>
          </div>
        </section>

        <section className="features-body-section">
          <div className="features-main-container">
            <div className="features-section-header">
              <span className="eyebrow">
                {pick("How It Fits Together", "یہ سب کیسے کام کرتا ہے")}
              </span>
              <RevealText as="h2" mode="words" trigger="view">
                {pick(
                  "Practical tools for hiring with clarity",
                  "اعتماد اور وضاحت کے ساتھ خدمات حاصل کرنے کے عملی ذرائع"
                )}
              </RevealText>
              <RevealText as="p" mode="block" trigger="view" delay={80}>
                {pick(
                  "Designed around upfront quotes, area-aware matching, and privacy by default.",
                  "شفاف ریٹس، علاقے کے مطابق میچنگ اور مکمل پرائیویسی کو مدنظر رکھتے ہوئے ڈیزائن کیا گیا۔"
                )}
              </RevealText>
            </div>

            <RevealGroup trigger="view" stagger={80} className="features-cards-grid">
              {platformFeatures.map((feat) => (
                <article key={feat.title} className="feature-item-card">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`icon-tile ${feat.tileHue}`}>
                      <feat.IconComponent className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="feature-item-tag">{feat.tag}</span>
                  </div>
                  <h3>{feat.title}</h3>
                  <p>{feat.description}</p>
                </article>
              ))}
            </RevealGroup>

            <div className="features-cta-banner">
              <div>
                <RevealText as="h2" mode="words" trigger="view">
                  {pick(
                    "Connect with local professionals near you.",
                    "اپنے قریبی مقامی ماہرین سے جڑیں۔"
                  )}
                </RevealText>
                <RevealText as="p" mode="block" trigger="view" delay={80}>
                  {pick(
                    `Post a household repair in ${siteConfig.city} or browse our ${siteConfig.categories.length} trade categories.`,
                    `${city} میں گھریلو مرمت کا کام پوسٹ کریں یا ہماری ${siteConfig.categories.length} سروس کیٹیگریز دیکھیں۔`
                  )}
                </RevealText>
              </div>
              <div className="features-cta-buttons">
                <Link href="/dashboard/jobs/new" className="button">
                  {t("landing.postAJob")}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="/services" className="text-link">
                  {pick("Explore Services", "خدمات دیکھیں")}{" "}
                  <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

export function ContactPageView() {
  const { t, pick } = useLanguage();
  const city = t("common.city");

  return (
    <div className="contact-page">
      <main id="main">
        <section className="contact-hero">
          <div className="container">
            <RevealText as="h1" mode="words" trigger="intro">
              {pick(
                `Contact ${siteConfig.name} Support`,
                `${siteConfig.name} سپورٹ سے رابطہ کریں`
              )}
            </RevealText>
            <RevealText as="p" mode="block" trigger="intro" delay={120}>
              {pick(
                `Have a question about posting a job, your account, or professional applications? Send our team in ${siteConfig.city} a direct inquiry.`,
                `کام پوسٹ کرنے، اپنے اکاؤنٹ یا پروفیشنل درخواست کے بارے میں کوئی سوال ہے؟ ${city} میں ہماری ٹیم کو براہِ راست پیغام بھیجیں۔`
              )}
            </RevealText>
          </div>
        </section>

        <section className="contact-main-container">
          <div className="contact-layout-grid">
            <RevealBlock trigger="view" className="contact-form-column">
              <ContactForm />
            </RevealBlock>

            <aside
              className="contact-info-stack"
              aria-label={pick("Support Information", "سپورٹ کی معلومات")}
            >
              <RevealBlock trigger="view" delay={0} className="contact-card contact-card-highlight">
                <span className="icon-tile tile-hue-coral">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="contact-card-content">
                  <h3>{pick("Direct Support Email", "براہِ راست سپورٹ ای میل")}</h3>
                  <p>
                    {pick(
                      "Send questions about jobs, account assistance, or dispute reviews.",
                      "کاموں، اکاؤنٹ میں مدد یا تنازعات کے جائزے کے لیے سوالات بھیجیں۔"
                    )}
                  </p>
                  <a
                    href="mailto:prolnk.support@gmail.com"
                    className="contact-highlight-text"
                  >
                    prolnk.support@gmail.com
                  </a>
                  <div className="contact-sub-text">
                    {pick(
                      "Inquiries are answered via email by our desk",
                      "ہماری سپورٹ ٹیم ای میل کے ذریعے جواب دیتی ہے"
                    )}
                  </div>
                </div>
              </RevealBlock>

              <RevealBlock trigger="view" delay={80} className="contact-card">
                <span className="icon-tile tile-hue-sky">
                  <Clock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="contact-card-content">
                  <h3>{pick("Response Hours", "جواب کے اوقات")}</h3>
                  <p>
                    {pick(
                      "Monday through Saturday: 9:00 AM – 8:00 PM PKT",
                      "پیر تا ہفتہ: صبح 9:00 بجے سے رات 8:00 بجے تک (پاکستانی وقت)"
                    )}
                  </p>
                  <div className="contact-note-accent">
                    {pick(
                      "Inquiries sent outside hours are answered next morning",
                      "اوقاتِ کار کے بعد بھیجے گئے پیغامات کا جواب اگلی صبح دیا جاتا ہے"
                    )}
                  </div>
                </div>
              </RevealBlock>

              <RevealBlock trigger="view" delay={160} className="contact-card">
                <span className="icon-tile tile-hue-sage">
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="contact-card-content">
                  <h3>{pick("Project Hub", "پروجیکٹ مرکز")}</h3>
                  <p>
                    {pick(`${siteConfig.name} Operations Hub`, `${siteConfig.name} آپریشنز ہب`)}
                    <br />
                    {pick(`${siteConfig.city}, Pakistan`, `${city}، پاکستان`)}
                  </p>
                </div>
              </RevealBlock>

              <RevealBlock trigger="view" delay={240} className="contact-card">
                <span className="icon-tile tile-hue-saffron">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="contact-card-content">
                  <h3>{pick("Spam Protection", "اسپام سے تحفظ")}</h3>
                  <p>
                    {pick(
                      "Daily inquiries are limited to 3 per client to protect our support inbox and ensure timely responses.",
                      "بروقت جواب یقینی بنانے اور اسپام سے بچاؤ کے لیے روزانہ زیادہ سے زیادہ 3 پیغامات کی حد مقرر ہے۔"
                    )}
                  </p>
                </div>
              </RevealBlock>
            </aside>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
