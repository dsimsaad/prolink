"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { HomeNavbar } from "./home-navbar";
import { NavigationAccountProvider } from "./use-navigation-account";
import { TopProgressBar } from "./top-progress-bar";
import { ScrollToTop } from "./scroll-to-top";
import {
  consumeForceHomeScrollTop,
  forceScrollWindowToTop,
  isAuthReturnPath,
} from "@/lib/navigation/home-scroll";
import {
  LanguageProvider,
  useLanguage,
  type Language,
} from "@/lib/i18n/LanguageContext";

function DashboardBackTrap({ pathname }: { pathname: string | null }) {
  useEffect(() => {
    if (!pathname) return;

    const isInsideDashboard =
      pathname === "/dashboard" ||
      pathname.startsWith("/dashboard/") ||
      pathname === "/user" ||
      pathname.startsWith("/user/") ||
      pathname === "/admin" ||
      pathname.startsWith("/admin/");

    if (!isInsideDashboard) return;

    // Push a guard entry on the current dashboard URL so pressing the browser Back arrow
    // stays inside the dashboard instead of popping back to the landing or sign-in page.
    window.history.pushState({ prolinkDashboardGuard: true }, "", window.location.href);

    function handlePopState() {
      const currentPath = window.location.pathname;
      const stillInDashboard =
        currentPath === "/dashboard" ||
        currentPath.startsWith("/dashboard/") ||
        currentPath === "/user" ||
        currentPath.startsWith("/user/") ||
        currentPath === "/admin" ||
        currentPath.startsWith("/admin/");

      if (stillInDashboard) {
        window.history.pushState(
          { prolinkDashboardGuard: true },
          "",
          window.location.href,
        );
      }
    }

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [pathname]);

  return null;
}

function SkipToContentLink() {
  const { t } = useLanguage();
  return (
    <a className="skip-link" href="#page-content">
      {t("common.skipToContent")}
    </a>
  );
}

export function SiteShell({
  initialLang = "en",
  urduFontClassName,
  children,
}: {
  initialLang?: Language;
  urduFontClassName?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const prevPathnameRef = useRef<string | null>(pathname);
  const managedScrollRestorationRef = useRef(false);

  useLayoutEffect(() => {
    const prevPath = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    if (typeof window === "undefined") return;

    if (isAuthReturnPath(pathname)) {
      try {
        if ("scrollRestoration" in window.history) {
          window.history.scrollRestoration = "manual";
          managedScrollRestorationRef.current = true;
        }
      } catch {
        // Ignore history restrictions
      }
      return;
    }

    const shouldForceTop =
      pathname === "/" &&
      (consumeForceHomeScrollTop() || isAuthReturnPath(prevPath));

    if (shouldForceTop) {
      try {
        if ("scrollRestoration" in window.history) {
          window.history.scrollRestoration = "manual";
          managedScrollRestorationRef.current = true;
        }
      } catch {
        // Ignore history restrictions
      }

      forceScrollWindowToTop();
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        forceScrollWindowToTop();
        raf2 = window.requestAnimationFrame(() => {
          forceScrollWindowToTop();
        });
      });
      const timer = window.setTimeout(forceScrollWindowToTop, 60);

      return () => {
        window.cancelAnimationFrame(raf1);
        if (raf2) window.cancelAnimationFrame(raf2);
        window.clearTimeout(timer);
      };
    }

    if (managedScrollRestorationRef.current) {
      managedScrollRestorationRef.current = false;
      try {
        if ("scrollRestoration" in window.history) {
          window.history.scrollRestoration = "auto";
        }
      } catch {
        // Ignore history restrictions
      }
    }
  }, [pathname]);

  // The marketing navbar belongs strictly to the landing page and public marketing pages
  const isPublicPage =
    pathname === "/" ||
    pathname === "/services" ||
    pathname?.startsWith("/services/") ||
    pathname === "/features" ||
    pathname?.startsWith("/features/") ||
    pathname === "/about" ||
    pathname?.startsWith("/about/") ||
    pathname === "/faqs" ||
    pathname === "/faq" ||
    pathname === "/contact" ||
    pathname === "/contact-us" ||
    pathname === "/privacy-policy" ||
    pathname === "/privacy";

  const needsNavigationAccount =
    isPublicPage ||
    pathname === "/become-professional" ||
    pathname?.startsWith("/become-professional/");

  const content = (
    <>
      <TopProgressBar />
      <DashboardBackTrap pathname={pathname} />
      <SkipToContentLink />
      {isPublicPage && <HomeNavbar />}
      <div id="page-content" tabIndex={-1}>
        {children}
      </div>
      {isPublicPage && <ScrollToTop />}
    </>
  );

  return (
    <LanguageProvider
      initialLang={initialLang}
      urduFontClassName={urduFontClassName}
    >
      {needsNavigationAccount ? (
        <NavigationAccountProvider>{content}</NavigationAccountProvider>
      ) : (
        content
      )}
    </LanguageProvider>
  );
}
