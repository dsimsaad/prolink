"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, MapPin } from "lucide-react";
import { Brand } from "./brand";
import { siteConfig } from "@/config/site";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  forceScrollWindowToTop,
  queueForceHomeScrollTop,
} from "@/lib/navigation/home-scroll";

export function SiteFooter() {
  const pathname = usePathname();
  const { t, translateCategory } = useLanguage();
  const featuredCategories = siteConfig.categories.slice(0, 4);
  const city = t("common.city");

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Brand
              variant="footer"
              onClick={() => {
                if (pathname === "/") {
                  forceScrollWindowToTop();
                } else {
                  queueForceHomeScrollTop();
                }
              }}
            />
            <p>
              {t("footer.taglineLine1", { city })}
              <br />
              {t("footer.taglineLine2")}
            </p>
          </div>
          <div>
            <h3>{t("footer.popularServices")}</h3>
            <div className="footer-link-list">
              {featuredCategories.map((category) => (
                <Link
                  key={category.slug}
                  href={category.href}
                  className="footer-link"
                >
                  {translateCategory(category.name)}
                </Link>
              ))}
              <Link href="/services" className="footer-link font-bold">
                {t("footer.viewAllServices")}{" "}
                <ArrowRight className="rtl-flip h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <div>
            <h3>{t("footer.discover")}</h3>
            <div className="footer-link-list">
              <Link href="/services" className="footer-link">
                {t("footer.allServices")}
              </Link>
              <Link href="/features" className="footer-link">
                {t("nav.features")}
              </Link>
              <Link href="/about" className="footer-link">
                {t("footer.aboutUs")}
              </Link>
              <Link href="/faqs" className="footer-link">
                {t("nav.faqs")}
              </Link>
              <Link href="/contact" className="footer-link">
                {t("nav.contactUs")}
              </Link>
              <Link href="/privacy-policy" className="footer-link">
                {t("footer.privacyPolicy")}
              </Link>
              <Link href="/sign-in" className="footer-link">
                {t("nav.signIn")}
              </Link>
            </div>
          </div>
          <div>
            <h3>{t("footer.activeHub")}</h3>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-[var(--on-dark)]">
              <MapPin className="h-3.5 w-3.5 text-[var(--secondary)]" aria-hidden="true" />
              <span>{city}</span>
            </div>
          </div>
        </div>

        <div className="footer-disclosure" role="note">
          {t("footer.disclosure")}
        </div>

        <div className="footer-bottom">
          <span>© 2026 {siteConfig.name}.</span>
          <span>{t("footer.locale")}</span>
        </div>
      </div>
    </footer>
  );
}
