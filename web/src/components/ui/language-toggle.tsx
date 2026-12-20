"use client";

import {
  preloadUrduDictionary,
  useLanguage,
  type Language,
} from "@/lib/i18n/LanguageContext";
import { cn } from "@/components/ui/cn";

export function LanguageToggle({
  className,
  size = "compact",
}: {
  className?: string;
  size?: "compact" | "sm";
}) {
  const { lang, setLang, t } = useLanguage();

  function handleSelect(next: Language) {
    if (next !== lang) {
      setLang(next);
    }
  }

  return (
    <div
      role="group"
      dir="ltr"
      aria-label={t("common.languageToggle")}
      className={cn(
        "relative inline-grid shrink-0 grid-cols-2 items-center rounded-full border border-[var(--brand)]/20 bg-[var(--surface-tint)] p-0.5 shadow-[inset_0_1px_2px_color-mix(in_srgb,_var(--ink)_4%,_transparent)]",
        size === "compact" ? "h-8" : "h-9",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 rounded-full bg-[var(--brand)] shadow-[0_1px_3px_color-mix(in_srgb,_var(--ink)_28%,_transparent)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          width: "calc((100% - 4px) / 2)",
          transform: `translateX(${lang === "ur" ? "100%" : "0%"})`,
        }}
      />

      <button
        type="button"
        aria-pressed={lang === "en"}
        onClick={() => handleSelect("en")}
        className={cn(
          "relative z-10 inline-flex h-full items-center justify-center rounded-full px-2 sm:px-2.5 text-[11px] leading-none tracking-wide transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
          lang === "en"
            ? "font-semibold !text-white"
            : "font-medium text-[var(--brand)]/80 hover:text-[var(--brand)]"
        )}
      >
        EN
      </button>

      <button
        type="button"
        aria-pressed={lang === "ur"}
        lang="ur"
        onMouseEnter={() => void preloadUrduDictionary()}
        onFocus={() => void preloadUrduDictionary()}
        onClick={() => handleSelect("ur")}
        className={cn(
          "relative z-10 inline-flex h-full items-center justify-center rounded-full px-2 sm:px-2.5 text-[12px] leading-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
          lang === "ur"
            ? "font-semibold !text-white"
            : "font-medium text-[var(--brand)]/80 hover:text-[var(--brand)]"
        )}
      >
        اردو
      </button>
    </div>
  );
}
