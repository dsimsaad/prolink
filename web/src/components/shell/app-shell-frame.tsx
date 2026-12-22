"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { MoreHorizontal, Star } from "lucide-react";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import { cn } from "@/components/ui/cn";
import { CountBadge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { FormField, Select } from "@/components/ui/form-controls";
import { InlineAlert } from "@/components/ui/inline-alert";
import {
  getMissingCustomerFieldTranslationKey,
  getMissingCustomerProfileFields,
  isCustomerProfileComplete,
} from "@/utils/customer-profile";
import {
  isNavItemActive,
  PORTAL_CONFIGS,
  type PortalId,
} from "@/components/shell/portal-config";
import { usePortalViewer } from "@/components/shell/shell-context";
import { NavIcon, Sidebar, SidebarNavList } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";
import { PortalRouteWarmer } from "@/components/shell/portal-route-warmer";
import { SupportChatLauncher } from "@/components/support/support-chat-launcher";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  readStoredLanguagePreferenceClient,
  writeModeCookie,
} from "@/lib/preferences/cookies";
import {
  persistAccountMode,
  seedAccountLanguageIfUnset,
} from "@/lib/preferences/account-preferences";
import {
  GENDER_VALUES,
  getGenderTranslationKey,
  normalizeGender,
  type GenderValue,
} from "@/utils/gender";

export function AppShellFrame({
  portal,
  children,
}: {
  portal: PortalId;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const config = PORTAL_CONFIGS[portal];
  const { t, translateStatus } = useLanguage();
  const {
    userId,
    professionalState,
    gender,
    customerProfile,
    updateGender,
    savingGender,
    genderModalOpen,
    setGenderModalOpen,
    availability,
    savingAvailability,
    updateAvailability,
    level,
    unreadMessages,
    mobileDrawerOpen,
    setMobileDrawerOpen,
  } = usePortalViewer();

  const isProApplicationRestricted =
    portal === "professional" &&
    (professionalState === "pending" || professionalState === "rejected");

  const missingCustomerFields = getMissingCustomerProfileFields(customerProfile);
  const showCustomerProfileBanner =
    portal === "customer" &&
    !isCustomerProfileComplete(customerProfile) &&
    pathname !== "/dashboard/profile";

  const [draftGender, setDraftGender] = useState<GenderValue | "">("");
  const [genderError, setGenderError] = useState<string | null>(null);

  // Sync prolink_mode cookie + user account preference when entering Customer or Professional portal;
  // never touch on Admin routes.
  useEffect(() => {
    if (portal === "customer") {
      writeModeCookie("hire");
      void persistAccountMode("hire");
    } else if (portal === "professional") {
      writeModeCookie("work");
      void persistAccountMode("work");
    }
  }, [portal]);

  // Seed account preferred_language once on mount if a logged-in user has never persisted one yet.
  useEffect(() => {
    const explicitLang = readStoredLanguagePreferenceClient();
    if (explicitLang) {
      void seedAccountLanguageIfUnset(explicitLang);
    }
  }, []);

  async function handleSaveGateGender(e: React.FormEvent) {
    e.preventDefault();
    const valid = normalizeGender(draftGender);
    if (!valid) {
      setGenderError(t("gender.requiredError"));
      return;
    }
    setGenderError(null);
    const ok = await updateGender(valid);
    if (ok) {
      setDraftGender("");
      setGenderModalOpen(false);
    }
  }

  const isMessagesWorkspace =
    pathname === "/dashboard/messages" ||
    pathname.startsWith("/dashboard/messages/") ||
    pathname === "/pro/messages" ||
    pathname.startsWith("/pro/messages/");

  const [mobileChatViewport, setMobileChatViewport] = useState<{
    height: number;
    offsetTop: number;
    keyboardOpen: boolean;
  } | null>(null);

  // Pin mobile chat shell to the visual viewport so opening the on-screen
  // keyboard (search box or composer) never pushes the top bar/search off-screen
  // or leaves blank whitespace underneath.
  useEffect(() => {
    if (!isMessagesWorkspace || typeof window === "undefined") return;

    const vv = window.visualViewport;
    let baselineHeight = Math.max(window.innerHeight, vv?.height ?? 0);
    let lastWidth = window.innerWidth;
    let focusTimer: number | null = null;

    const update = () => {
      if (window.innerWidth >= 640) {
        setMobileChatViewport(null);
        return;
      }

      const currentHeight = Math.round(vv ? vv.height : window.innerHeight);
      const currentOffsetTop = Math.round(vv ? vv.offsetTop : 0);

      if (
        Math.abs(window.innerWidth - lastWidth) > 10 ||
        currentHeight > baselineHeight
      ) {
        baselineHeight = currentHeight;
        lastWidth = window.innerWidth;
      }

      const activeEl = document.activeElement;
      const inputFocused =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement;

      const keyboardOpen =
        inputFocused && baselineHeight - currentHeight > 110;

      setMobileChatViewport((prev) => {
        if (
          prev &&
          prev.height === currentHeight &&
          prev.offsetTop === currentOffsetTop &&
          prev.keyboardOpen === keyboardOpen
        ) {
          return prev;
        }
        return {
          height: currentHeight,
          offsetTop: currentOffsetTop,
          keyboardOpen,
        };
      });

      if (inputFocused && window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };

    const handleFocusChange = () => {
      update();
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      focusTimer = window.setTimeout(update, 150);
    };

    const raf = requestAnimationFrame(update);
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", handleFocusChange);
    document.addEventListener("focusout", handleFocusChange);

    return () => {
      cancelAnimationFrame(raf);
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", handleFocusChange);
      document.removeEventListener("focusout", handleFocusChange);
    };
  }, [isMessagesWorkspace]);

  const activeMobileChatViewport = isMessagesWorkspace
    ? mobileChatViewport
    : null;
  const hideBottomBarForKeyboard = Boolean(
    activeMobileChatViewport?.keyboardOpen
  );

  const profileTabItem = {
    label: "Profile",
    labelKey: "nav.profile" as const,
    href: config.profileHref,
    icon: "profile" as const,
  };
  const midIndex = Math.floor(config.bottomTabs.length / 2);
  const mobileBottomItems =
    portal === "admin"
      ? config.bottomTabs
      : [
          ...config.bottomTabs.slice(0, midIndex),
          profileTabItem,
          ...config.bottomTabs.slice(midIndex),
        ];

  return (
    <div
      style={
        activeMobileChatViewport
          ? {
              top: `${activeMobileChatViewport.offsetTop}px`,
              height: `${activeMobileChatViewport.height}px`,
            }
          : undefined
      }
      className={cn(
        "portal-root flex flex-col sm:h-screen sm:flex-row sm:overflow-hidden",
        isMessagesWorkspace
          ? "fixed inset-x-0 top-0 h-dvh overflow-hidden sm:static sm:inset-auto"
          : "min-h-screen"
      )}
    >
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-[var(--surface)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--text)] focus:shadow-[var(--shadow-popover)]"
      >
        {t("common.skipToMain")}
      </a>

      {!isProApplicationRestricted && <Sidebar config={config} />}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar config={config} />

        <main
          id="dashboard-main"
          tabIndex={-1}
          className={cn(
            "relative z-0 min-h-0 flex-1 focus:outline-none",
            isMessagesWorkspace
              ? hideBottomBarForKeyboard
                ? "overflow-hidden pb-0 pt-2 sm:pb-0"
                : "overflow-hidden pb-16 pt-2 sm:pb-0"
              : isProApplicationRestricted
                ? "overflow-y-auto pb-10"
                : "overflow-y-auto pb-24 sm:pb-0"
          )}
        >
          {isMessagesWorkspace ? (
            <div className="h-full w-full min-h-0">{children}</div>
          ) : (
            <div
              className={cn(
                "mx-auto w-full px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8",
                config.maxWidthClass
              )}
            >
              {showCustomerProfileBanner && (
                <div className="mb-5">
                  <InlineAlert
                    tone="warning"
                    role="status"
                    title={t("profileGate.bannerTitle")}
                    action={
                      <ButtonLink href="/dashboard/profile?complete=1" size="sm">
                        {t("profileGate.cta")}
                      </ButtonLink>
                    }
                  >
                    {t("profileGate.bannerDesc", {
                      fields: missingCustomerFields
                        .map((f) => t(getMissingCustomerFieldTranslationKey(f)))
                        .join(", "),
                    })}
                  </InlineAlert>
                </div>
              )}
              {portal === "professional" && !isProApplicationRestricted && !gender && (
                <div className="mb-5">
                  <InlineAlert
                    tone="warning"
                    role="status"
                    title={t("gender.gateTitle")}
                    action={
                      <Button
                        size="sm"
                        onClick={() => {
                          setGenderError(null);
                          setGenderModalOpen(true);
                        }}
                      >
                        {t("gender.gateCta")}
                      </Button>
                    }
                  >
                    {t("gender.gateDescription")}
                  </InlineAlert>
                </div>
              )}
              {portal === "professional" &&
                !isProApplicationRestricted &&
                availability !== "available" && (
                <div className="mb-5">
                  <InlineAlert tone="warning" role="status">
                    {t("shell.availabilityWarning", {
                      status: translateStatus(availability),
                    })}
                  </InlineAlert>
                </div>
              )}
              <div key={pathname} className="dash-page-enter min-w-0">
                {children}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Drawer */}
      {!isProApplicationRestricted && (
      <Drawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title={
          <Image
            src="/images/logo.png?v=6"
            alt="ProLink"
            width={168}
            height={64}
            sizes="168px"
            quality={75}
            className="h-11 w-auto object-contain"
          />
        }
      >
        {portal === "professional" && (
          <div className="mb-4 space-y-2.5 rounded-[var(--radius-surface)] border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3">
            <Link
              href="/pro/level"
              onClick={() => setMobileDrawerOpen(false)}
              className="flex items-center justify-between gap-2 rounded-full border border-[var(--accent-border)] bg-[var(--surface-cream)] px-3 py-1.5 text-xs font-semibold text-[var(--warning)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--warning-soft)]"
            >
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Star
                  className="h-3.5 w-3.5 shrink-0 fill-[var(--accent)] text-[var(--accent-ink)]"
                  aria-hidden="true"
                />
                <span>{t("levels.short", { level })}</span>
              </span>
              <span className="text-[11px] font-medium text-[var(--accent-ink)]">
                {t("levels.seeLevel")}
              </span>
            </Link>

            <div
              role="group"
              aria-label={t("shell.availability")}
              className="grid grid-cols-3 gap-1.5"
            >
              {(
                [
                  { key: "available", labelKey: "status.available", dot: "bg-[var(--success)]" },
                  { key: "busy", labelKey: "status.busy", dot: "bg-[var(--warning)]" },
                  { key: "offline", labelKey: "status.offline", dot: "bg-[var(--neutral)]" },
                ] as Array<{
                  key: ProfessionalAvailability;
                  labelKey: "status.available" | "status.busy" | "status.offline";
                  dot: string;
                }>
              ).map((opt) => {
                const selected = availability === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={savingAvailability}
                    aria-pressed={selected}
                    onClick={() => void updateAvailability(opt.key)}
                    className={cn(
                      "inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors disabled:opacity-50",
                      selected
                        ? "border-[var(--brand-soft-border)] bg-[var(--surface)] font-semibold text-[var(--text)] shadow-xs"
                        : "border-transparent bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface)]/70 hover:text-[var(--text)]"
                    )}
                  >
                    <span
                      className={cn("h-2 w-2 shrink-0 rounded-full", opt.dot)}
                      aria-hidden="true"
                    />
                    <span className="truncate">{t(opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <SidebarNavList
          config={config}
          onSelect={() => setMobileDrawerOpen(false)}
        />
      </Drawer>
      )}

      {/* Professional Gender Completion Dialog */}
      <Dialog
        open={genderModalOpen}
        onClose={() => {
          if (!savingGender) {
            setGenderModalOpen(false);
          }
        }}
        title={t("gender.gateModalTitle")}
        description={t("gender.gateModalDesc")}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={savingGender}
              onClick={() => setGenderModalOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="shell-gender-completion-form"
              loading={savingGender}
              disabled={savingGender}
            >
              {savingGender ? t("gender.saving") : t("gender.saveButton")}
            </Button>
          </>
        }
      >
        <form
          id="shell-gender-completion-form"
          onSubmit={(e) => void handleSaveGateGender(e)}
          className="space-y-4"
        >
          <FormField
            label={t("gender.label")}
            required
            error={genderError ?? undefined}
          >
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                required
                value={draftGender}
                onChange={(e) => {
                  setDraftGender(e.target.value as GenderValue | "");
                  if (genderError) setGenderError(null);
                }}
              >
                <option value="">{t("gender.placeholder")}</option>
                {GENDER_VALUES.map((val) => (
                  <option key={val} value={val}>
                    {t(getGenderTranslationKey(val))}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
        </form>
      </Dialog>

      {/* Mobile Bottom Tab Bar (5 direct links with Profile in the center) */}
      {!isProApplicationRestricted && !hideBottomBarForKeyboard && (
      <nav
        aria-label={`${config.roleLabel} quick navigation`}
        className="fixed inset-x-0 bottom-0 z-30 flex min-h-16 items-center justify-around border-t border-[var(--border)] bg-[var(--surface)] px-1 pb-[env(safe-area-inset-bottom)] sm:hidden"
      >
        {mobileBottomItems.map((item) => {
          const active = isNavItemActive(item, pathname);
          const badgeCount =
            item.icon === "messages" && unreadMessages > 0 ? unreadMessages : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)]",
                active
                  ? "text-[var(--primary)] font-semibold"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              )}
            >
              <NavIcon iconKey={item.icon} className="h-5 w-5" />
              <span className="truncate max-w-full">{t(item.labelKey)}</span>
              {badgeCount > 0 && (
                <CountBadge
                  count={badgeCount}
                  label={t("shell.unreadMessages", { count: badgeCount })}
                  className="absolute end-2 top-0.5 scale-90"
                />
              )}
            </Link>
          );
        })}
        {portal === "admin" && (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label={t("shell.nav.more")}
            className={cn(
              "relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium hover:bg-[var(--surface-muted)]",
              pathname.startsWith("/admin/insights") ||
                pathname.startsWith("/admin/market-insights") ||
                pathname.startsWith("/admin/analytics") ||
                pathname.startsWith("/admin/audit") ||
                pathname.startsWith("/admin/categories") ||
                pathname.startsWith("/admin/disputes") ||
                pathname.startsWith("/admin/reports") ||
                pathname.startsWith("/admin/support") ||
                pathname.startsWith("/admin/profile")
                ? "text-[var(--primary)] font-semibold"
                : "text-[var(--text-muted)] hover:text-[var(--text)]"
            )}
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            <span className="truncate max-w-full">{t("shell.nav.more")}</span>
          </button>
        )}
      </nav>
      )}

      {!isProApplicationRestricted && <PortalRouteWarmer portal={portal} />}

      {(portal === "customer" || portal === "professional") && userId && (
        <SupportChatLauncher
          portal={portal}
          userId={userId}
          hidden={isMessagesWorkspace}
        />
      )}
    </div>
  );
}
