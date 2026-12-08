"use client";

import Link from "next/link";
import { ArrowRight, Briefcase } from "lucide-react";
import { RevealText } from "@/components/motion";
import type { ProfessionalState } from "@/utils/professional";
import { useLanguage, type Language } from "@/lib/i18n/LanguageContext";
import { en } from "@/lib/i18n/en";
import { ur } from "@/lib/i18n/ur";

interface BecomeProfessionalCtaProps {
  state: ProfessionalState;
  variant: "navbar" | "landing-section" | "menu-item" | "mobile";
  reviewNote?: string | null;
  className?: string;
  onClick?: () => void;
}

export function getCtaConfig(
  state: ProfessionalState,
  variant?: "navbar" | "landing-section" | "menu-item" | "mobile",
  lang: Language = "en"
): {
  href: string;
  label: string;
} {
  const dict = lang === "ur" ? ur : en;
  switch (state) {
    case "logged_out":
      return {
        href: "/become-professional/sign-in",
        label: dict["nav.becomeProfessionalLower"],
      };
    case "none":
      return {
        href: "/become-professional",
        label: dict["nav.becomeProfessionalLower"],
      };
    case "pending":
      return {
        href: "/become-professional",
        label:
          variant === "menu-item" || variant === "mobile"
            ? dict["nav.cta.applicationPending"]
            : dict["nav.cta.applicationUnderReview"],
      };
    case "approved":
      return {
        href: "/pro",
        label: dict["nav.cta.switchToPro"],
      };
    case "rejected":
      return {
        href: "/become-professional",
        label:
          variant === "navbar"
            ? dict["nav.cta.reapplyPro"]
            : variant === "menu-item"
              ? dict["nav.cta.viewApplication"]
              : dict["nav.cta.updateReapply"],
      };
    case "suspended":
      return {
        href: "/become-professional",
        label: dict["nav.cta.accountOnHold"],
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
  const { lang, t } = useLanguage();
  const { href, label } = getCtaConfig(state, variant, lang);

  if (variant === "navbar") {
    if (state === "pending" || state === "approved" || state === "suspended") {
      return null;
    }

    const isRejected = state === "rejected";

    return (
      <Link
        href={href}
        className={`button outline small ${
          isRejected ? "border-[var(--accent-border)] text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" : ""
        } ${className}`.trim()}
        onClick={onClick}
      >
        {label}
      </Link>
    );
  }

  if (variant === "mobile") {
    return (
      <Link
        href={href}
        className={`button outline small ${className}`.trim()}
        style={{ alignSelf: "flex-start", marginTop: "4px" }}
        onClick={onClick}
      >
        {label}
      </Link>
    );
  }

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
