"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Search, ShieldCheck, Star, X } from "lucide-react";
import { CategoryIcon } from "./category-icon";
import type { CategoryIconKey, TileHue } from "@/config/site";
import type { PublicLandingProfessional } from "@/lib/public/public-professionals";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { siteConfig } from "@/config/site";

export type LandingSignInTarget =
  | {
      kind: "professional";
      professional: PublicLandingProfessional;
      query?: string;
    }
  | {
      kind: "category";
      label: string;
      categoryName: string;
      iconKey: CategoryIconKey;
      tileHue: TileHue;
    }
  | {
      kind: "search";
      query: string;
      totalCount?: number;
    };

interface LandingSignInModalProps {
  target: LandingSignInTarget | null;
  onClose: () => void;
}

export function LandingSignInModal({
  target,
  onClose,
}: LandingSignInModalProps) {
  const { pick, translateCategory } = useLanguage();
  const primaryLinkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!target) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.requestAnimationFrame(() => {
      primaryLinkRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [target, onClose]);

  if (!target) {
    return null;
  }

  let nextPath = "/dashboard/professionals";
  if (target.kind === "professional" && target.professional.is_live_db) {
    nextPath = `/dashboard/professionals/${target.professional.profile_id}`;
  }

  const signInHref = `/sign-in?next=${encodeURIComponent(nextPath)}`;
  const signUpHref = `/sign-up?next=${encodeURIComponent(nextPath)}`;

  const firstName =
    target.kind === "professional"
      ? target.professional.full_name.trim().split(/\s+/)[0] ||
        target.professional.full_name
      : "";

  const formatCategoryLabel = (catName: string | undefined) => {
    if (!catName || catName === "Others") {
      return pick("Specialty trade", "خصوصی سروس");
    }
    return translateCategory(catName);
  };

  return (
    <div
      className="tr-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="tr-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="landing-signin-title"
      >
        <button
          type="button"
          className="tr-modal-close"
          onClick={onClose}
          aria-label={pick("Close sign-in prompt", "سائن ان پرامپٹ بند کریں")}
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        {target.kind === "professional" && (
          <div className="tr-modal-pro-card">
            <Image
              src={target.professional.image_url}
              alt={target.professional.full_name}
              width={48}
              height={48}
              sizes="48px"
              quality={72}
              unoptimized={target.professional.image_url.startsWith("http")}
              className="tr-modal-pro-avatar"
            />
            <div className="min-w-0 flex-1">
              <div className="tr-pro-name-row">
                <p className="tr-modal-chip-label truncate">
                  {target.professional.full_name}
                </p>
                {target.professional.verified && (
                  <ShieldCheck
                    className="tr-pro-verified h-4 w-4"
                    aria-label={pick("Reviewed professional", "منظور شدہ ماہر")}
                  />
                )}
              </div>
              <p className="tr-modal-pro-meta">
                <span>
                  {formatCategoryLabel(target.professional.category_names[0])}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {pick(
                    `${target.professional.years_experience} yrs exp`,
                    `${target.professional.years_experience} سال تجربہ`
                  )}
                </span>
                {target.professional.rating_count > 0 &&
                  target.professional.avg_rating !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
                        <Star
                          className="tr-pro-star h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        {target.professional.avg_rating.toFixed(1)} (
                        {target.professional.rating_count})
                      </span>
                    </>
                  )}
              </p>
            </div>
          </div>
        )}

        {target.kind === "category" && (
          <div className="tr-modal-chip">
            <span
              className={`inline-grid h-8 w-8 shrink-0 place-items-center rounded-full tile-hue-${target.tileHue}`}
            >
              <CategoryIcon iconKey={target.iconKey} className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <span className="tr-modal-chip-cat">
                {formatCategoryLabel(target.categoryName)}
              </span>
              <p className="tr-modal-chip-label">{target.label}</p>
            </div>
          </div>
        )}

        {target.kind === "search" && (
          <div className="tr-modal-chip">
            <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-full tile-hue-cobalt">
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <span className="tr-modal-chip-cat">
                {target.totalCount !== undefined
                  ? pick(
                      `${target.totalCount} matching professionals`,
                      `${target.totalCount} متعلقہ ماہرین`
                    )
                  : pick("Search professionals", "ماہرین تلاش کریں")}
              </span>
              <p className="tr-modal-chip-label">{target.query}</p>
            </div>
          </div>
        )}

        <h2 id="landing-signin-title" className="tr-modal-title">
          {target.kind === "professional"
            ? pick(
                `Sign in to connect with ${firstName}`,
                `${firstName} سے رابطے کے لیے سائن ان کریں`
              )
            : pick("Sign in to continue", "جاری رکھنے کے لیے سائن ان کریں")}
        </h2>

        <p className="tr-modal-desc">
          {target.kind === "professional"
            ? pick(
                `Sign in or create a free ${siteConfig.name} account to view full reviews, send a direct request, and compare itemised PKR offers in ${siteConfig.city}.`,
                `${siteConfig.city} میں مکمل ریویوز دیکھنے، براہِ راست درخواست بھیجنے اور تفصیلی PKR پیشکشوں کا موازنہ کرنے کے لیے سائن ان کریں یا مفت اکاؤنٹ بنائیں۔`
              )
            : pick(
                `Sign in or create a free ${siteConfig.name} account to browse reviewed local professionals in ${siteConfig.city} and compare itemised PKR offers.`,
                `${siteConfig.city} میں منظور شدہ مقامی ماہرین دیکھنے اور تفصیلی PKR پیشکشوں کا موازنہ کرنے کے لیے سائن ان کریں یا مفت اکاؤنٹ بنائیں۔`
              )}
        </p>

        <div className="tr-modal-actions">
          <Link
            ref={primaryLinkRef}
            href={signInHref}
            className="button w-full"
          >
            <span>{pick("Sign in", "سائن ان کریں")}</span>
            <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
          </Link>

          <Link href={signUpHref} className="button outline w-full">
            <span>{pick("Create an account", "نیا اکاؤنٹ بنائیں")}</span>
          </Link>
        </div>

        <div className="tr-modal-footer-link">
          <Link href="/sign-in?next=/dashboard/jobs/new" className="text-link">
            <span>
              {pick(
                "Or sign in to post a job directly",
                "یا براہِ راست کام پوسٹ کرنے کے لیے سائن ان کریں"
              )}
            </span>
            <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
