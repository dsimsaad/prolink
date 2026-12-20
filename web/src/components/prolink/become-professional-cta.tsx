"use client";

import Link from "next/link";
import { ArrowRight, Briefcase } from "lucide-react";
import { RevealText } from "@/components/motion";
import type { ProfessionalState } from "@/utils/professional";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/en";

interface BecomeProfessionalCtaProps {
  state: ProfessionalState;
  variant: "landing-section" | "menu-item";
  reviewNote?: string | null;
  className?: string;
  onClick?: () => void;
}

export function getCtaConfig(
  state: ProfessionalState,
  variant: "landing-section" | "menu-item" | undefined,
  t: (key: TranslationKey) => string
): {
  href: string;
  label: string;
} {
  switch (state) {
    case "logged_out":
      return {
        href: "/become-professional/sign-in",
        label: t("nav.becomeProfessionalLower"),
      };
    case "none":
      return {
        href: "/become-professional",
        label: t("nav.becomeProfessionalLower"),
      };
    case "pending":
      return {
        href: "/pro",
        label:
          variant === "menu-item"
            ? t("nav.cta.applicationPending")
            : t("nav.cta.applicationUnderReview"),
      };
    case "approved":
      return {
        href: "/pro",
        label: t("nav.cta.switchToPro"),
      };
    case "rejected":
      return {
        href: "/pro",
        label:
          variant === "menu-item"
            ? t("nav.cta.viewApplication")
            : t("nav.cta.updateReapply"),
      };
    case "suspended":
      return {
        href: "/become-professional",
        label: t("nav.cta.accountOnHold"),
      };
  }
}

export function BecomeProfessionalCta({
  state,
  variant,
  reviewNote,
  className = "",
  onClick,
}: BecomeProfessionalCtaProps) {
  const { t } = useLanguage();
  const { href, label } = getCtaConfig(state, variant, t);

  if (variant === "menu-item") {
    return (
      <Link
        href={href}
        className={className.trim()}
        role="menuitem"
        onClick={onClick}
      >
        {label}
      </Link>
    );
  }

  if (variant === "landing-section") {
    if (state === "pending" || state === "approved" || state === "suspended") {
      return null;
    }

    const isRejected = state === "rejected";

    return (
      <div className={`closing-track closing-track--pro ${className}`.trim()}>
        <div className="closing-track-kicker">
          <span
            className={`icon-tile closing-track-icon ${
              isRejected ? "tile-hue-coral" : "tile-hue-saffron"
            }`}
          >
            <Briefcase className="h-4 w-4" aria-hidden="true" />
          </span>
          <span
            className={`closing-track-eyebrow ${
              isRejected
                ? "closing-track-eyebrow--coral"
                : "closing-track-eyebrow--saffron"
            }`}
          >
            {isRejected
              ? t("landing.proCtaRejectedEyebrow")
              : t("landing.proCtaEyebrow")}
          </span>
        </div>
        <RevealText as="h2" mode="words" trigger="view">
          {isRejected
            ? t("landing.proCtaRejectedTitle")
            : t("landing.proCtaTitle")}
        </RevealText>
        <RevealText as="p" mode="block" trigger="view" delay={80}>
          {isRejected
            ? reviewNote
              ? t("landing.proCtaRejectedFeedback", { note: reviewNote })
              : t("landing.proCtaRejectedDesc")
            : t("landing.proCtaDesc")}
        </RevealText>
        <div className="closing-track-actions">
          <Link
            href={href}
            className={`button outline ${
              isRejected
                ? "border-[var(--accent-border)] text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]"
                : ""
            }`.trim()}
            onClick={onClick}
          >
            {label} <ArrowRight className="rtl-flip h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  return null;
}
