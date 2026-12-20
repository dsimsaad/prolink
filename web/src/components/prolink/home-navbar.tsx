"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { Brand } from "./brand";
import { BecomeProfessionalCta } from "./become-professional-cta";
import { useNavigationAccount } from "./use-navigation-account";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  forceScrollWindowToTop,
  queueForceHomeScrollTop,
} from "@/lib/navigation/home-scroll";
import type { TranslationKey } from "@/lib/i18n/en";

const navigation: { href: string; labelKey: TranslationKey }[] = [
  { href: "/dashboard/professionals", labelKey: "nav.findProfessionals" },
  { href: "/services", labelKey: "nav.services" },
  { href: "/features", labelKey: "nav.features" },
  { href: "/about", labelKey: "nav.about" },
  { href: "/faqs", labelKey: "nav.faqs" },
  { href: "/contact", labelKey: "nav.contact" },
];

export function HomeNavbar() {
  const { isLoggedIn, isChecking, isAdmin, proState, userName, handleSignOut } =
    useNavigationAccount();
  const { t } = useLanguage();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 10);
    }
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: PointerEvent) {
      const container = userMenuRef.current;
      if (!container) return;
      const path =
        typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.includes(container) || container.contains(event.target as Node)) {
        return;
      }
      setUserMenuOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setUserMenuOpen(false);
      }
    }
    if (userMenuOpen) {
      document.addEventListener("pointerdown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [userMenuOpen]);

  const hasProPortal =
    proState === "approved" ||
    proState === "pending" ||
    proState === "rejected";

  const brandHref = isLoggedIn
    ? isAdmin
      ? "/admin"
      : hasProPortal
        ? "/pro"
        : "/dashboard"
    : "/";

  return (
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`.trim()}>
      <div className="site-header-pill flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
        <Brand
          href={brandHref}
          onClick={() => {
            if (brandHref !== "/") return;
            if (pathname === "/") {
              forceScrollWindowToTop();
            } else {
              queueForceHomeScrollTop();
            }
          }}
        />

        {/* Desktop Navigation Links */}
        <nav
          className="hidden items-center gap-1 lg:flex"
          aria-label={t("nav.mainNavigation")}
        >
          {navigation.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : item.href.startsWith("/#")
                  ? false
                  : pathname === item.href ||
                    pathname.startsWith(item.href + "/");

            return (
              <Link
                href={item.href}
                key={item.href}
                className={`relative inline-flex h-16 items-center px-3 text-sm font-medium transition-[color,font-weight] duration-300 ease-out after:absolute after:bottom-2.5 after:left-3 after:right-3 after:h-0.5 after:rounded-full after:origin-left rtl:after:origin-right after:scale-x-0 after:bg-[var(--secondary)] after:transition-transform after:duration-300 after:ease-out after:content-[''] ${
                  active
                    ? "font-semibold text-[var(--ink)] after:scale-x-100"
                    : "text-[var(--muted)] hover:text-[var(--ink)] hover:after:scale-x-100"
                }`}
              >
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>

        {/* Header Actions: single LanguageToggle + Desktop Auth/CTA + Mobile Hamburger */}
        <div className="flex items-center gap-2 lg:gap-2.5">
          <LanguageToggle size="compact" />

          <div className="hidden items-center gap-2.5 lg:flex">
            {isChecking ? (
              <span
                aria-hidden="true"
                className="inline-block h-[38px] w-[88px] rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/70"
              />
            ) : isLoggedIn ? (
              <div className="user-menu-container" ref={userMenuRef}>
                <button
                  type="button"
                  className="user-menu-button"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="true"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                >
                  <span className="user-avatar-pill">
                    {userName ? userName.charAt(0).toUpperCase() : "U"}
                  </span>
                  <span className="user-name-text">{userName}</span>
                  <span className="ms-0.5 text-[9px] opacity-70">▼</span>
                </button>
                {userMenuOpen && (
                  <div className="user-dropdown-panel" role="menu">
                    <div className="user-dropdown-header">
                      <strong>{userName}</strong>
                      <small>
                        {isAdmin
                          ? t("nav.role.admin")
                          : proState === "approved"
                            ? t("nav.role.approvedPro")
                            : proState === "pending"
                              ? t("nav.role.pendingPro")
                              : proState === "rejected"
                                ? t("nav.role.rejectedPro")
                                : proState === "suspended"
                                  ? t("nav.role.suspendedPro")
                                  : t("nav.role.customer")}
                      </small>
                    </div>
                    <Link
                      href={isAdmin ? "/admin" : "/dashboard"}
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      {isAdmin ? t("nav.adminPortal") : t("nav.myDashboard")}
                    </Link>
                    {!isAdmin && (
                      <Link
                        href="/dashboard/vouchers"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                      >
                        {t("nav.vouchers")}
                      </Link>
                    )}
                    {!isAdmin && (
                      <BecomeProfessionalCta
                        variant="menu-item"
                        state={proState}
                        onClick={() => setUserMenuOpen(false)}
                      />
                    )}
                    <button
                      type="button"
                      className="sign-out-btn"
                      role="menuitem"
                      onClick={async () => {
                        await handleSignOut();
                        setUserMenuOpen(false);
                        setMenuOpen(false);
                      }}
                    >
                      {t("nav.signOut")}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/sign-in"
                className="inline-flex items-center rounded-full border border-[var(--brand)] bg-white px-5 py-2 text-sm font-semibold text-[var(--brand)] transition-all duration-200 hover:bg-[var(--surface-tint)] hover:border-[var(--brand-hover)] hover:text-[var(--brand-hover)]"
              >
                {t("nav.signIn")}
              </Link>
            )}

            {/* Become a Professional Button (hidden for admins) */}
            {!isAdmin && (
              <Link
                href={
                  isLoggedIn
                    ? hasProPortal
                      ? "/pro"
                      : "/become-professional"
                    : "/become-professional/sign-in?mode=signup"
                }
                className="inline-flex items-center gap-2 rounded-full border border-white bg-[var(--brand)] px-5 py-2 text-sm font-semibold !text-white text-white shadow-xs transition-all duration-200 hover:bg-[var(--brand-hover)] active:scale-[0.98]"
              >
                <span>
                  {isLoggedIn && hasProPortal
                    ? t("nav.proDashboard")
                    : t("nav.becomeProfessional")}
                </span>
                <ArrowUpRight className="rtl-flip h-4 w-4 text-white" aria-hidden="true" />
              </Link>
            )}
          </div>

          <button
            type="button"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border)] p-2.5 text-[var(--ink)] transition hover:bg-[var(--surface-tint)] lg:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label={
              menuOpen ? t("nav.closeNavigation") : t("nav.openNavigation")
            }
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="pointer-events-auto mx-auto mt-2.5 max-w-[1240px] max-h-[calc(100dvh-96px)] overflow-y-auto overscroll-contain rounded-3xl border border-[var(--border)] bg-[var(--surface-white)]/98 px-4 pb-5 pt-3 shadow-[var(--shadow-float)] backdrop-blur-xl lg:hidden">
          <nav
            className="mx-auto grid max-w-7xl gap-1"
            aria-label={t("nav.mobileNavigation")}
          >
            {isLoggedIn && (
              <div className="mb-2 rounded-xl border border-[var(--border)] bg-[var(--surface-tint)] p-3 text-xs">
                <div>
                  {t("nav.signedInAs")} <strong>{userName}</strong>
                </div>
                {proState === "approved" && (
                  <span className="mt-1 block font-semibold text-[var(--brand)]">
                    ✓ {t("nav.role.approvedPro")}
                  </span>
                )}
                {proState === "pending" && (
                  <span className="mt-1 block font-semibold text-[var(--brand)]">
                    ⏳ {t("nav.role.pendingPro")}
                  </span>
                )}
              </div>
            )}
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-[44px] items-center rounded-full px-4 py-3 text-sm font-medium text-[var(--ink)] transition hover:bg-[var(--secondary-soft)]"
                onClick={() => setMenuOpen(false)}
              >
                {t(item.labelKey)}
              </Link>
            ))}

            <div className="mt-2 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-4 min-[420px]:grid-cols-2">
              {isLoggedIn ? (
                <>
                  <Link
                    href={isAdmin ? "/admin" : hasProPortal ? "/pro" : "/dashboard"}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border)] px-4 py-3 text-center text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--surface-tint)]"
                    onClick={() => setMenuOpen(false)}
                  >
                    {isAdmin ? t("nav.adminPortal") : t("nav.dashboard")}
                  </Link>
                  {!isAdmin && (
                    <Link
                      href="/dashboard/vouchers"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border)] px-4 py-3 text-center text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--surface-tint)]"
                      onClick={() => setMenuOpen(false)}
                    >
                      {t("nav.vouchers")}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--danger-soft)] px-4 py-3 text-center text-sm font-semibold text-[var(--danger)] transition hover:bg-[var(--danger-border)]"
                    onClick={async () => {
                      await handleSignOut();
                      setUserMenuOpen(false);
                      setMenuOpen(false);
                    }}
                  >
                    {t("nav.signOut")}
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/sign-in"
                    className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--brand)] bg-white px-4 py-3 text-center text-sm font-semibold text-[var(--brand)] transition hover:bg-[var(--surface-tint)]"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t("nav.signIn")}
                  </Link>
                  <Link
                    href="/become-professional/sign-in?mode=signup"
                    className="mobile-become-pro-btn inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white bg-[var(--brand)] px-4 py-3 text-center text-sm font-semibold !text-white text-white shadow-xs transition hover:bg-[var(--brand-hover)]"
                    onClick={() => setMenuOpen(false)}
                  >
                    <span className="!text-white text-white">
                      {t("nav.becomeProfessional")}
                    </span>
                    <ArrowUpRight className="rtl-flip h-4 w-4 !text-white text-white" aria-hidden="true" />
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
