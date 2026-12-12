"use client";

import Link from "next/link";
import {
  ArrowRight,
  Cookie,
  Database,
  Eye,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { RevealText } from "@/components/motion";
import { SiteFooter } from "@/components/prolink/site-footer";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function PrivacyPolicyClient() {
  const { t, pick } = useLanguage();
  const city = t("common.city");

  const highlights = [
    {
      icon: Lock,
      tileHue: "tile-hue-cobalt",
      title: pick("Private phone numbers", "فون نمبر مکمل طور پر محفوظ"),
      description: pick(
        "Your contact number stays hidden until you accept an offer from a professional.",
        "آپ کا رابطہ نمبر اس وقت تک پوشیدہ رہتا ہے جب تک آپ کسی ماہر کی پیشکش منظور نہ کریں۔"
      ),
    },
    {
      icon: MapPin,
      tileHue: "tile-hue-saffron",
      title: pick("Controlled location sharing", "مقام کی محفوظ شراکت"),
      description: pick(
        "Open job listings only show your general area; exact address details stay protected.",
        "کھلی درخواستوں میں صرف آپ کا عمومی علاقہ دکھایا جاتا ہے؛ مکمل پتہ محفوظ رہتا ہے۔"
      ),
    },
    {
      icon: Cookie,
      tileHue: "tile-hue-sage",
      title: pick("No ad tracking", "کوئی اشتہاری ٹریکنگ نہیں"),
      description: pick(
        "We only use essential cookies for sign-in sessions, language, and workspace mode.",
        "ہم صرف لاگ ان سیشن، زبان اور ورک اسپیس موڈ کے لیے ضروری کوکیز استعمال کرتے ہیں۔"
      ),
    },
  ];

  const sections = [
    {
      id: "information-we-collect",
      icon: Database,
      title: pick("1. Information we collect", "1. ہم کون سی معلومات جمع کرتے ہیں"),
      points: [
        pick(
          "Account information: your full name, email address, Pakistani mobile number, gender, and residential address when you create or complete your profile.",
          "اکاؤنٹ کی معلومات: آپ کا مکمل نام، ای میل ایڈریس، پاکستانی موبائل نمبر، جنس اور رہائشی پتہ جب آپ اپنا پروفائل بناتے یا مکمل کرتے ہیں۔"
        ),
        pick(
          "Job & offer details: service descriptions, trade categories, budget ranges, preferred dates, approximate and pinned service locations in Lahore, itemised quotes, and job lifecycle events.",
          "کام اور پیشکشوں کی تفصیلات: سروس کی وضاحت، کیٹیگری، بجٹ کی حد، مطلوبہ تاریخ، لاہور میں مقام، تفصیلی کوٹیشنز اور کام کے مراحل۔"
        ),
        pick(
          "Professional verification & profile data: skills, experience, service areas, optional profile photo, bio, and verification documents submitted during a professional application.",
          "پروفیشنل تصدیق اور پروفائل ڈیٹا: مہارتیں، تجربہ، سروس علاقے، پروفائل تصویر، تعارف اور درخواست کے دوران جمع کرائی گئی تصدیقی معلومات۔"
        ),
        pick(
          "Communications & reviews: in-app job chat messages, customer ratings, written reviews, support inquiries, and dispute reports.",
          "رابطے اور ریویوز: ایپ کے اندر کام سے متعلق پیغامات، صارفین کی ریٹنگز، ریویوز، سپورٹ پیغامات اور تنازعات کی رپورٹس۔"
        ),
      ],
    },
    {
      id: "how-we-use",
      icon: UserCheck,
      title: pick("2. How we use your information", "2. ہم آپ کی معلومات کیسے استعمال کرتے ہیں"),
      points: [
        pick(
          `Connect homeowners in ${siteConfig.city} with relevant local tradespeople and deliver itemised offers and job status notifications.`,
          `${city} کے گھرانوں کو متعلقہ مقامی ماہرین سے جوڑنے اور پیشکشوں و کام کی اپڈیٹس پہنچانے کے لیے۔`
        ),
        pick(
          "Review and approve professional applications, maintain marketplace safety, and resolve customer or professional disputes fairly.",
          "پروفیشنل درخواستوں کا جائزہ لینے، پلیٹ فارم کی حفاظت برقرار رکھنے اور تنازعات کو منصفانہ انداز میں حل کرنے کے لیے۔"
        ),
        pick(
          "Calculate verified ratings, marketplace insights, and professional XP levels based on completed jobs and reviews.",
          "مکمل شدہ کاموں اور ریویوز کی بنیاد پر تصدیق شدہ ریٹنگز، مارکیٹ بصیرت اور پروفیشنل لیول/XP کا حساب لگانے کے لیے۔"
        ),
        pick(
          "Remember your preferred language (English or Urdu) and active workspace mode (Hire or Work) across sessions.",
          "مختلف سیشنز میں آپ کی منتخب زبان (انگریزی یا اردو) اور ورک اسپیس موڈ یاد رکھنے کے لیے۔"
        ),
      ],
    },
    {
      id: "contact-and-location-privacy",
      icon: ShieldCheck,
      title: pick(
        "3. Phone number, location & chat privacy",
        "3. فون نمبر، مقام اور چیٹ کی رازداری"
      ),
      points: [
        pick(
          "Phone numbers are never publicly displayed on open job posts or public directory cards. Contact numbers are unlocked only between the customer and the professional whose offer is accepted.",
          "فون نمبرز کبھی بھی کھلی درخواستوں یا عوامی کارڈز پر ظاہر نہیں کیے جاتے۔ رابطہ نمبر صرف صارف اور اس پروفیشنل کے درمیان کھولا جاتا ہے جس کی پیشکش منظور ہو۔"
        ),
        pick(
          "Before an offer is accepted, professionals only see your neighbourhood/area and approximate map region—never your exact house address.",
          "پیشکش منظور ہونے سے پہلے ماہرین صرف آپ کا عمومی علاقہ دیکھ سکتے ہیں—آپ کا درست گھر کا پتہ پوشیدہ رہتا ہے۔"
        ),
        pick(
          "In-app messages are private to the customer and assigned professional on that job. Administrators can review chat logs only if a formal dispute is opened on that job.",
          "ایپ کے اندر پیغامات صرف متعلقہ صارف اور تفویض کردہ ماہر تک محدود رہتے ہیں۔ منتظمین صرف اسی صورت میں پیغامات دیکھ سکتے ہیں جب اس کام پر باقاعدہ تنازعہ درج کیا جائے۔"
        ),
      ],
    },
    {
      id: "cookies-and-sessions",
      icon: Cookie,
      title: pick("4. Cookies & session storage", "4. کوکیز اور سیشن اسٹوریج"),
      points: [
        pick(
          "Authentication cookies keep you signed in securely and automatically expire after 30 days of inactivity or immediately when you sign out.",
          "توثیقی کوکیز آپ کو محفوظ طریقے سے لاگ ان رکھتی ہیں اور 30 دن کی غیر فعالیت کے بعد یا سائن آؤٹ کرتے ہی فوراً ختم ہو جاتی ہیں۔"
        ),
        pick(
          "Preference cookies store your chosen language and Hire/Work mode so the interface opens the way you left it.",
          "ترجیحی کوکیز آپ کی منتخب زبان اور موڈ محفوظ رکھتی ہیں تاکہ انٹرفیس آپ کی پسند کے مطابق کھلے۔"
        ),
        pick(
          "We do not sell your personal information or share it with third-party advertising networks.",
          "ہم آپ کی ذاتی معلومات فروخت نہیں کرتے اور نہ ہی انہیں کسی تیسرے فریق کے اشتہاری نیٹ ورک کے ساتھ شیئر کرتے ہیں۔"
        ),
      ],
    },
    {
      id: "security-and-rights",
      icon: Eye,
      title: pick(
        "5. Data protection, retention & your choices",
        "5. ڈیٹا کا تحفظ اور آپ کے اختیارات"
      ),
      points: [
        pick(
          "Database access is enforced with Row-Level Security (RLS) policies so users can only access records belonging to their own account or active jobs.",
          "ڈیٹا بیس تک رسائی Row-Level Security (RLS) پالیسیوں کے تحت محفوظ ہے تاکہ ہر صارف صرف اپنے اکاؤنٹ یا فعال کاموں کا ڈیٹا دیکھ سکے۔"
        ),
        pick(
          "You can review and update your profile details, phone number, address, trade areas, and saved favorite professionals at any time from your dashboard.",
          "آپ کسی بھی وقت اپنے ڈیش بورڈ سے پروفائل کی تفصیلات، فون نمبر، پتہ، سروس علاقے اور پسندیدہ ماہرین اپڈیٹ کر سکتے ہیں۔"
        ),
        pick(
          `To request an export or deletion of your account data, email us at ${siteConfig.supportEmail} or submit a request via our Contact Us page.`,
          `اپنے اکاؤنٹ کا ڈیٹا حاصل کرنے یا حذف کروانے کے لیے ${siteConfig.supportEmail} پر ای میل کریں یا ہم سے رابطہ کریں صفحے کے ذریعے درخواست بھیجیں۔`
        ),
      ],
    },
    {
      id: "platform-commission-policy",
      icon: MessageSquare,
      title: pick(
        "6. Platform commission policy (10% revenue share) & payments",
        "6. پلیٹ فارم کمیشن پالیسی (10% حصہ) اور ادائیگیاں"
      ),
      points: [
        pick(
          "Platform commission policy: ProLink retains a flat 10% service commission from the gross revenue of every completed job performed by a professional on the platform. Professionals keep the remaining 90% as their net profit.",
          "پلیٹ فارم کمیشن پالیسی: ProLink ہر مکمل شدہ کام کی کل آمدنی میں سے 10% سروس کمیشن وصول کرتا ہے، جبکہ باقی 90% پروفیشنل کا خالص منافع ہوتا ہے۔"
        ),
        pick(
          "Transparent breakdown: Both professionals (in their Overview and Performance dashboards) and administrators (in Platform Analytics) see the full breakdown of gross job revenue (100%), the 10% platform commission, and the 90% professional net profit.",
          "شفاف حساب کتاب: پروفیشنلز (اپنے اوور ویو اور پرفارمنس ڈیش بورڈ میں) اور منتظمین (اینالیٹکس میں) کل آمدنی (100%)، 10% پلیٹ فارم کمیشن اور 90% خالص منافع کی مکمل تفصیل دیکھ سکتے ہیں۔"
        ),
        pick(
          "ProLink does not store bank or card credentials. Agreed job prices are confirmed through itemised offers on the platform.",
          "ProLink بینک یا کارڈ کی معلومات محفوظ نہیں کرتا۔ طے شدہ قیمتیں پلیٹ فارم پر تفصیلی پیشکشوں کے ذریعے طے پاتی ہیں۔"
        ),
        pick(
          siteConfig.disclosure,
          t("footer.disclosure")
        ),
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <main id="main">
        {/* Hero Banner */}
        <section className="relative overflow-hidden border-b border-[var(--border)] bg-[var(--surface-tint)] pt-28 pb-14 sm:pt-36 sm:pb-20">
          <div className="container">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft-border)] bg-[var(--surface-white)]/90 px-3.5 py-1 text-xs font-semibold text-[var(--brand)] shadow-2xs">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{pick("Privacy & Trust", "رازداری اور اعتماد")}</span>
              </span>

              <RevealText
                as="h1"
                mode="words"
                trigger="intro"
                className="mt-4 text-3xl font-bold tracking-tight text-[var(--text)] sm:text-4xl"
              >
                {pick("Privacy Policy", "پرائیویسی پالیسی")}
              </RevealText>

              <RevealText
                as="p"
                mode="block"
                trigger="intro"
                delay={120}
                className="mt-3 text-base leading-relaxed text-[var(--text-muted)]"
              >
                {pick(
                  `How ${siteConfig.name} collects, protects, and uses your information when you hire or offer local home services in ${siteConfig.city}.`,
                  `${city} میں گھریلو خدمات حاصل کرتے یا فراہم کرتے وقت ${siteConfig.name} آپ کی معلومات کو کس طرح جمع، محفوظ اور استعمال کرتا ہے۔`
                )}
              </RevealText>

              <p className="mt-3 text-xs font-medium text-[var(--text-muted)]">
                {pick("Last updated: December 2026", "آخری تازہ کاری: دسمبر 2026")}
              </p>
            </div>

            {/* Key Privacy Highlights */}
            <div className="mx-auto mt-10 grid max-w-4xl gap-4 sm:auto-rows-fr sm:grid-cols-3">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex h-full flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_8px_24px_-14px_color-mix(in_srgb,_var(--ink)_10%,_transparent)]"
                  >
                    <span
                      className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${item.tileHue}`}
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <h2 className="mt-3 text-sm font-semibold text-[var(--text)]">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Detailed Policy Sections */}
        <section className="py-12 sm:py-16">
          <div className="container">
            <div className="mx-auto max-w-3xl space-y-5">
              {sections.map((section) => {
                const Icon = section.icon;
                return (
                  <article
                    key={section.id}
                    id={section.id}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[0_4px_18px_-12px_color-mix(in_srgb,_var(--ink)_8%,_transparent)] sm:p-6"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]"
                        aria-hidden="true"
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <h2 className="text-lg font-semibold text-[var(--text)]">
                        {section.title}
                      </h2>
                    </div>

                    <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
                      {section.points.map((point, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span
                            aria-hidden="true"
                            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand)]"
                          />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}

              {/* Questions CTA */}
              <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--brand-soft)] p-5 sm:flex-row sm:items-center sm:p-6">
                <div className="space-y-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[var(--text)]">
                    <Mail className="h-4 w-4 text-[var(--brand)]" aria-hidden="true" />
                    <span>
                      {pick("Questions about your privacy?", "اپنی رازداری کے بارے میں کوئی سوال ہے؟")}
                    </span>
                  </h2>
                  <p className="text-sm text-[var(--text-muted)]">
                    {pick(
                      `Reach our support team anytime at ${siteConfig.supportEmail} or send us a message.`,
                      `کسی بھی وقت ${siteConfig.supportEmail} پر رابطہ کریں یا ہمیں پیغام بھیجیں۔`
                    )}
                  </p>
                </div>
                <Link
                  href="/contact"
                  className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-sm font-semibold !text-white transition-colors hover:bg-[var(--brand-hover)]"
                >
                  <span>{t("nav.contactUs")}</span>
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
