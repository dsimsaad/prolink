"use client";

import "@/app/(public)/contact/contact.css";
import "@/components/portal-contact/portal-contact.css";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Check,
  Clock,
  FileCheck2,
  Home,
  Mail,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { ContactForm } from "@/components/prolink/contact-form";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { createClient } from "@/utils/supabase/client";

export interface ProApplicationStatusViewProps {
  userId: string;
  state: "pending" | "rejected";
  userName: string;
  userEmail: string;
  reviewNote: string | null;
  appliedAt: string | null;
  reviewedAt: string | null;
}

function formatDate(iso: string | null, lang: "en" | "ur"): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  return new Intl.DateTimeFormat(lang === "ur" ? "ur-PK" : "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(parsed));
}

export function ProApplicationStatusView({
  userId,
  state,
  userName,
  userEmail,
  reviewNote,
  appliedAt,
  reviewedAt,
}: ProApplicationStatusViewProps) {
  const { lang, pick } = useLanguage();
  const router = useRouter();
  const isRejected = state === "rejected";
  const appliedDate = formatDate(appliedAt, lang);
  const reviewedDate = formatDate(reviewedAt, lang);
  const firstName = userName.trim().split(/\s+/)[0] || userName;

  // Automatically refresh if an admin updates this professional application while open
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`pro-application-status-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "professional_profiles",
          filter: `profile_id=eq.${userId}`,
        },
        () => {
          router.refresh();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, router]);

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-7 pb-6">
      {/* Modern Hero Status Card */}
      <section
        aria-label={
          isRejected
            ? pick("Application decision", "درخواست کا فیصلہ")
            : pick("Application review status", "درخواست کے جائزے کی صورتحال")
        }
        className={
          isRejected
            ? "relative overflow-hidden rounded-[28px] border border-[var(--danger-border)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--danger-soft)_55%,var(--surface))_0%,var(--surface)_58%,color-mix(in_srgb,var(--surface-cream)_60%,var(--surface))_100%)] p-6 shadow-[0_14px_38px_-18px_color-mix(in_srgb,var(--ink)_14%,transparent)] sm:p-8 lg:p-10"
            : "relative overflow-hidden rounded-[28px] border border-[var(--brand-soft-border)] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--brand-soft)_72%,var(--surface))_0%,var(--surface)_55%,color-mix(in_srgb,var(--secondary-soft)_42%,var(--surface))_100%)] p-6 shadow-[0_14px_38px_-18px_color-mix(in_srgb,var(--brand)_18%,transparent)] sm:p-8 lg:p-10"
        }
      >
        {/* Subtle Decorative Soft Orbs */}
        <div
          aria-hidden="true"
          className={
            isRejected
              ? "pointer-events-none absolute -end-20 -top-20 h-56 w-56 rounded-full bg-[var(--danger)]/[0.06] blur-2xl"
              : "pointer-events-none absolute -end-20 -top-20 h-60 w-60 rounded-full bg-[var(--brand)]/[0.08] blur-2xl"
          }
        />
        <div
          aria-hidden="true"
          className={
            isRejected
              ? "pointer-events-none absolute -bottom-24 start-12 h-52 w-52 rounded-full bg-[var(--accent)]/[0.09] blur-2xl"
              : "pointer-events-none absolute -bottom-24 start-12 h-52 w-52 rounded-full bg-[var(--secondary)]/[0.09] blur-2xl"
          }
        />

        <div className="relative z-10 space-y-6">
          {/* Top Status Pill Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={
                isRejected
                  ? "inline-flex items-center gap-2 rounded-full border border-[var(--danger-border)] bg-[var(--surface)]/90 px-3.5 py-1.5 text-xs font-semibold text-[var(--danger)] shadow-2xs backdrop-blur-sm"
                  : "inline-flex items-center gap-2 rounded-full border border-[var(--brand-soft-border)] bg-[var(--surface)]/90 px-3.5 py-1.5 text-xs font-semibold text-[var(--brand)] shadow-2xs backdrop-blur-sm"
              }
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {!isRejected && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--brand)] opacity-60" />
                )}
                <span
                  className={
                    isRejected
                      ? "relative inline-flex h-2 w-2 rounded-full bg-[var(--danger)]"
                      : "relative inline-flex h-2 w-2 rounded-full bg-[var(--brand)]"
                  }
                />
              </span>
              {isRejected
                ? pick("Application Not Approved", "درخواست منظور نہیں ہوئی")
                : pick("Application Under Review", "درخواست زیرِ جائزہ ہے")}
            </span>

            {!isRejected && appliedDate && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
                <FileCheck2 className="h-3.5 w-3.5 text-[var(--brand)]" aria-hidden="true" />
                {pick(`Submitted ${appliedDate}`, `جمع شدہ: ${appliedDate}`)}
              </span>
            )}

            {isRejected && reviewedDate && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-1 text-xs font-medium text-[var(--text-muted)]">
                <Clock className="h-3.5 w-3.5 text-[var(--danger)]" aria-hidden="true" />
                {pick(`Reviewed ${reviewedDate}`, `جائزہ: ${reviewedDate}`)}
              </span>
            )}
          </div>

          {/* Main Heading & Icon */}
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <div
              className={
                isRejected
                  ? "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--danger-border)] bg-[var(--surface)] text-[var(--danger)] shadow-sm"
                  : "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[var(--brand-soft-border)] bg-[var(--surface)] text-[var(--brand)] shadow-sm"
              }
            >
              {isRejected ? (
                <ShieldAlert className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Clock className="h-7 w-7" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-[30px] sm:leading-[1.18]">
                {isRejected
                  ? pick(
                      `${firstName}, your professional application wasn't approved`,
                      `${firstName}، آپ کی پروفیشنل درخواست منظور نہیں ہو سکی`
                    )
                  : pick(
                      `We're reviewing your application, ${firstName}`,
                      `${firstName}، ہم آپ کی درخواست کا جائزہ لے رہے ہیں`
                    )}
              </h1>

              <p className="max-w-2xl text-[15px] leading-relaxed text-[var(--body)]">
                {isRejected
                  ? pick(
                      "Our review team wasn't able to approve your professional profile right now. Review the reason below — if you think we made a mistake or want to provide more details about your experience, message our support team directly.",
                      "ہماری ٹیم اس وقت آپ کی پروفیشنل پروفائل منظور نہیں کر سکی۔ نیچے دی گئی وجہ دیکھیں — اگر آپ کو لگتا ہے کہ ہم سے غلطی ہوئی ہے یا آپ مزید معلومات فراہم کرنا چاہتے ہیں تو نیچے سپورٹ سے رابطہ کریں۔"
                    )
                  : pick(
                      `Thank you for applying to join ${siteConfig.name} as a professional. Our verification desk is reviewing your profile and trade details. You'll receive a notification the moment a decision is made.`,
                      `${siteConfig.name} پر بطور پروفیشنل درخواست دینے کا شکریہ۔ ہماری ٹیم آپ کی پروفائل اور مہارتوں کی تفصیلات کا جائزہ لے رہی ہے۔ فیصلہ ہوتے ہی آپ کو اطلاع مل جائے گی۔`
                    )}
              </p>
            </div>
          </div>

          {/* Pending: Modern 3-Step Verification Progress Bar */}
          {!isRejected && (
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <div className="flex items-start gap-3 rounded-2xl border border-[var(--success-border)] bg-[var(--surface)]/90 p-4 shadow-2xs">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--success-soft)] text-[var(--success)]">
                  <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--success)]">
                    {pick("Step 1 · Done", "مرحلہ 1 · مکمل")}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">
                    {pick("Application received", "درخواست موصول ہو گئی")}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {pick("Your details are safely on file.", "آپ کی تفصیلات محفوظ ہیں۔")}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-[var(--brand)]/35 bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--brand)]/10">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--brand)]">
                    {pick("Step 2 · In Progress", "مرحلہ 2 · جاری ہے")}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">
                    {pick("Team verification", "ٹیم کی تصدیق")}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {pick(
                      "We're checking your trade skills and areas.",
                      "ہم آپ کی مہارتوں اور علاقوں کی جانچ کر رہے ہیں۔"
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/70 p-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wide text-[var(--text-muted)]">
                    {pick("Step 3 · Next", "مرحلہ 3 · اگلا")}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">
                    {pick("Instant notification", "فوری اطلاع")}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {pick(
                      "Full Pro workspace unlocks right on approval.",
                      "منظوری کے فوراً بعد مکمل پروفیشنل پورٹل کھل جائے گا۔"
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Rejected: Highlighted Reviewer Reason Box */}
          {isRejected && (
            <div
              role="region"
              aria-label={pick("Rejection reason", "مسترد ہونے کی وجہ")}
              className="rounded-2xl border border-[var(--danger-border)] border-s-4 border-s-[var(--danger)] bg-[var(--surface)] p-5 shadow-xs"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--danger-soft)] text-[var(--danger)]">
                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--danger)]">
                    {pick("Reason for rejection", "مسترد ہونے کی وجہ")}
                  </p>
                  <p className="text-[15px] leading-relaxed font-medium text-[var(--ink)]">
                    {reviewNote?.trim()
                      ? reviewNote
                      : pick(
                          "Your application did not meet our current verification requirements.",
                          "آپ کی درخواست ہماری موجودہ تصدیقی شرائط پر پوری نہیں اتری۔"
                        )}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Support Section: Clean 2-Column Layout matching Portal Contact Page */}
      <div className="portal-contact-shell">
        <section
          aria-label={pick("Support query and information", "سپورٹ فارم اور معلومات")}
          className="contact-layout-grid"
        >
          <div className="contact-form-column">
            <ContactForm
              defaultFullName={userName}
              defaultEmail={userEmail}
              defaultTopic="professional"
              heading={
                isRejected
                  ? pick(
                      "Contact us about this decision",
                      "اس فیصلے کے بارے میں ہم سے رابطہ کریں"
                    )
                  : pick(
                      "Have a question? Write to support",
                      "کوئی سوال ہے؟ سپورٹ کو لکھیں"
                    )
              }
              messagePlaceholder={
                isRejected
                  ? pick(
                      "Let us know if you think this was a mistake, or share additional details about your trade experience and profile...",
                      "اگر آپ سمجھتے ہیں کہ کوئی غلطی ہوئی ہے تو ہمیں بتائیں، یا اپنے تجربے اور پروفائل کی مزید تفصیلات لکھیں..."
                    )
                  : pick(
                      "Write your question or share any extra details about your pending professional application...",
                      "اپنی زیرِ جائزہ پروفیشنل درخواست سے متعلق اپنا سوال یا مزید تفصیل یہاں لکھیں..."
                    )
              }
            />
          </div>

          <aside
            className="contact-info-stack"
            aria-label={pick("Helpful details", "مفید معلومات")}
          >
            <div className="contact-card contact-card-highlight">
              <span className="icon-tile tile-hue-coral">
                <Mail className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="contact-card-content">
                <h3>
                  {isRejected
                    ? pick("Appeal or Add Info", "اپیل کریں یا مزید معلومات دیں")
                    : pick("Direct Support Desk", "براہِ راست سپورٹ ٹیم")}
                </h3>
                <p>
                  {isRejected
                    ? pick(
                        "Think we made a mistake? Send us a message with any extra context and our team will re-evaluate your profile.",
                        "اگر آپ کو لگتا ہے کہ ہم سے غلطی ہوئی ہے تو اضافی معلومات بھیجیں، ہماری ٹیم دوبارہ جائزہ لے گی۔"
                      )
                    : pick(
                        "Have a question while your request is in review? Send a query using the form or email us directly.",
                        "اگر جائزے کے دوران آپ کا کوئی سوال ہے تو فارم کے ذریعے پیغام بھیجیں یا براہِ راست ای میل کریں۔"
                      )}
                </p>
                <a
                  href={`mailto:${siteConfig.supportEmail}`}
                  className="contact-highlight-text"
                >
                  {siteConfig.supportEmail}
                </a>
              </div>
            </div>

            <div className="contact-card">
              <span className="icon-tile tile-hue-sky">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="contact-card-content">
                <h3>{pick("Review & Support Hours", "جائزے اور سپورٹ کے اوقات")}</h3>
                <p>
                  {pick(
                    "Monday through Saturday: 9:00 AM – 8:00 PM PKT",
                    "پیر تا ہفتہ: صبح 9:00 بجے سے رات 8:00 بجے تک"
                  )}
                </p>
                <div className="contact-note-accent">
                  {pick(
                    "You'll be notified automatically via the bell icon above",
                    "جائزہ مکمل ہوتے ہی اوپر گھنٹی کے نشان پر اطلاع آ جائے گی"
                  )}
                </div>
              </div>
            </div>

            <div className="contact-card">
              <span className="icon-tile tile-hue-sage">
                <Home className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="contact-card-content">
                <h3>{pick("Need to hire a pro?", "کوئی ماہر بلوانا چاہتے ہیں؟")}</h3>
                <p>
                  {pick(
                    "Your Customer portal is always active. Switch to Hire anytime in the top bar or open it below.",
                    "آپ کا کسٹمر پورٹل ہمیشہ فعال ہے۔ آپ اوپر موجود سوئچ سے کسی بھی وقت Hire پورٹل پر جا سکتے ہیں۔"
                  )}
                </p>
                <Link
                  href="/dashboard"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-white)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
                >
                  <span>{pick("Open Customer Portal", "کسٹمر پورٹل کھولیں")}</span>
                  <ArrowRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}
