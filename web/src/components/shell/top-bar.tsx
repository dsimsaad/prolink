"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  Bell,
  Briefcase,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  Headphones,
  LogOut,
  Menu,
  Shield,
  Star,
  Ticket,
  User,
} from "lucide-react";
import { siteConfig } from "@/config/site";
import { getCtaConfig } from "@/components/prolink/become-professional-cta";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { CountBadge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/button";
import { LanguageToggle } from "@/components/ui/language-toggle";
import { ActionMenu, Popover, type MenuItem } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/tabs";
import { NotificationRow } from "@/components/ui/notification-row";
import { memo, useMemo, useState, useSyncExternalStore } from "react";
import { isNavItemActive, type PortalConfig } from "@/components/shell/portal-config";
import { usePortalViewer } from "@/components/shell/shell-context";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/en";
import { writeModeCookie } from "@/lib/preferences/cookies";
import { persistAccountMode } from "@/lib/preferences/account-preferences";
import { performClientSignOut } from "@/lib/auth/client-sign-out";

function subscribeToMinute(onStoreChange: () => void) {
  const id = window.setInterval(onStoreChange, 60_000);
  return () => window.clearInterval(id);
}

function noopSubscribe() {
  return () => {};
}

function getMinuteSnapshot(): number {
  return Math.floor(Date.now() / 60_000);
}

function getServerMinuteSnapshot(): number | null {
  return null;
}

const WEEKDAY_FORMATTERS: Record<"en" | "ur", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", { weekday: "long" }),
  ur: new Intl.DateTimeFormat("ur-PK", { weekday: "long" }),
};

const DATE_FORMATTERS: Record<"en" | "ur", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }),
  ur: new Intl.DateTimeFormat("ur-PK", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }),
};

const AVAILABILITY_META: Record<
  ProfessionalAvailability,
  { labelKey: TranslationKey; dotClass: string }
> = {
  available: { labelKey: "status.available", dotClass: "bg-[var(--success)]" },
  busy: { labelKey: "status.busy", dotClass: "bg-[var(--warning)]" },
  offline: { labelKey: "status.offline", dotClass: "bg-[var(--neutral)]" },
};

function getSectionLabelKey(
  config: PortalConfig,
  pathname: string
): TranslationKey | null {
  for (const group of config.navGroups) {
    for (const item of group.items) {
      if (isNavItemActive(item, pathname)) {
        return item.labelKey;
      }
    }
  }
  return null;
}

export const TopBar = memo(function TopBar({ config }: { config: PortalConfig }) {
  const pathname = usePathname();
  const [bellOpen, setBellOpen] = useState(false);
  const { t, lang } = useLanguage();
  const {
    portal,
    name,
    email,
    role,
    professionalState,
    availability,
    savingAvailability,
    updateAvailability,
    level,
    unreadMessages,
    unreadNotifications,
    recentNotifications,
    ensureRecentNotificationsLoaded,
    markingAllNotificationsRead,
    markNotificationRead,
    markAllNotificationsRead,
    setMobileDrawerOpen,
  } = usePortalViewer();

  const messagesInBottomTabs = config.bottomTabs.some(
    (item) => item.icon === "messages"
  );

  const hasProPortal =
    professionalState === "approved" ||
    professionalState === "pending" ||
    professionalState === "rejected";

  const isProApplicationRestricted =
    portal === "professional" &&
    (professionalState === "pending" || professionalState === "rejected");

  const showHireWorkSwitch =
    portal === "professional" || (portal === "customer" && hasProPortal);

  const minuteTick = useSyncExternalStore(
    showHireWorkSwitch ? noopSubscribe : subscribeToMinute,
    getMinuteSnapshot,
    getServerMinuteSnapshot
  );

  const dayDatePill = useMemo(() => {
    if (showHireWorkSwitch || minuteTick === null) return null;
    const now = new Date(minuteTick * 60_000);
    return {
      isoDate: now.toISOString().slice(0, 10),
      weekdayLabel: WEEKDAY_FORMATTERS[lang].format(now),
      dateLabel: DATE_FORMATTERS[lang].format(now),
    };
  }, [showHireWorkSwitch, minuteTick, lang]);

  const sectionLabelKey = getSectionLabelKey(config, pathname);
  const sectionLabel = sectionLabelKey ? t(sectionLabelKey) : "";
  const isHome = pathname === config.homeHref;

  const userMenuItems = useMemo<MenuItem[]>(() => {
    const items: MenuItem[] = [
      {
        key: "profile",
        label: t("nav.profile"),
        href: isProApplicationRestricted ? "/dashboard/profile" : config.profileHref,
        icon: <User className="h-4 w-4" />,
      },
    ];

    if (portal !== "admin") {
      items.push({
        key: "vouchers",
        label: t("nav.vouchers"),
        href: "/dashboard/vouchers",
        icon: <Ticket className="h-4 w-4" />,
      });
    }

    if (portal === "professional" && professionalState === "approved") {
      items.push({
        key: "level",
        label: t("levels.seeLevel"),
        href: "/pro/level",
        icon: <Award className="h-4 w-4" />,
      });
    }

    if (portal !== "admin" && !hasProPortal) {
      const cta = getCtaConfig(professionalState, "menu-item", t);
      items.push({
        key: "become-pro",
        label: cta.label,
        href: cta.href,
        icon: <Briefcase className="h-4 w-4" />,
      });
    }

    if (role === "admin" && portal !== "admin") {
      items.push({
        key: "admin",
        label: t("nav.admin"),
        href: "/admin",
        icon: <Shield className="h-4 w-4" />,
      });
    }

    items.push(
      {
        key: "support",
        label: t("nav.support"),
        href: `mailto:${siteConfig.supportEmail}`,
        icon: <Headphones className="h-4 w-4" />,
      },
      {
        key: "sign-out",
        label: t("nav.signOut"),
        onClick: () => void performClientSignOut(),
        icon: <LogOut className="h-4 w-4" />,
        tone: "destructive",
        dividerBefore: true,
      }
    );

    return items;
  }, [
    t,
    isProApplicationRestricted,
    config.profileHref,
    portal,
    professionalState,
    hasProPortal,
    role,
  ]);

  const availInfo = AVAILABILITY_META[availability];
  const availLabel = t(availInfo.labelKey);
  const availabilityMenuItems = useMemo<MenuItem[]>(
    () =>
      (["available", "busy", "offline"] as ProfessionalAvailability[]).map(
        (opt) => ({
          key: opt,
          label: t(AVAILABILITY_META[opt].labelKey),
          disabled: savingAvailability,
          icon: (
            <span
              className={cn(
                "inline-block h-2 w-2 rounded-full",
                AVAILABILITY_META[opt].dotClass
              )}
            />
          ),
          onClick: () => void updateAvailability(opt),
        })
      ),
    [t, savingAvailability, updateAvailability]
  );

  return (
    <div className="sticky top-0 z-30 shrink-0 px-2.5 pt-2.5 sm:px-6 sm:pt-3 lg:px-8">
      <header
        className={cn(
          "mx-auto flex h-[52px] w-full items-center justify-between gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-2 shadow-[var(--shadow-card)] backdrop-blur-md sm:h-[60px] sm:gap-3 sm:px-5",
          config.maxWidthClass
        )}
      >
      {/* Start: mobile menu button, restricted brand logo, Work|Hire switch, and section label */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        {!isProApplicationRestricted && (
          <div className="relative shrink-0 sm:hidden">
            <IconButton
              label={t("nav.openNavigation")}
              variant="secondary"
              size="sm"
              tooltip={false}
              onClick={() => setMobileDrawerOpen(true)}
            >
              <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
            </IconButton>
            {!messagesInBottomTabs && unreadMessages > 0 && (
              <CountBadge
                count={unreadMessages}
                label={t("shell.unreadMessages", { count: unreadMessages })}
                className="pointer-events-none absolute -end-1 -top-1 scale-90"
              />
            )}
          </div>
        )}

        {isProApplicationRestricted && (
          <Link
            href="/pro"
            aria-label="ProLink"
            className="flex shrink-0 items-center pe-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            <Image
              src="/images/logo.png?v=6"
              alt="ProLink"
              width={132}
              height={48}
              sizes="132px"
              quality={75}
              className="hidden h-9 w-auto object-contain sm:block"
            />
            <Image
              src="/icon.png?v=6"
              alt="ProLink"
              width={32}
              height={32}
              sizes="32px"
              quality={75}
              className="block h-8 w-8 rounded-full object-contain sm:hidden"
            />
          </Link>
        )}

        {showHireWorkSwitch && (
          <SegmentedControl
            ariaLabel={t("shell.workspaceMode")}
            options={[
              {
                key: "work",
                label: t("shell.work"),
                href: "/pro",
                active: portal === "professional",
                onClick: () => {
                  writeModeCookie("work");
                  void persistAccountMode("work");
                },
              },
              {
                key: "hire",
                label: t("shell.hire"),
                href: "/dashboard",
                active: portal === "customer",
                onClick: () => {
                  writeModeCookie("hire");
                  void persistAccountMode("hire");
                },
              },
            ]}
          />
        )}

        {!showHireWorkSwitch && dayDatePill && (
          <time
            dateTime={dayDatePill.isoDate}
            className="hidden sm:inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-muted)]/70 px-3.5 py-1.5 text-[13px] leading-none whitespace-nowrap"
          >
            <CalendarDays
              className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]"
              aria-hidden="true"
            />
            <span className="font-semibold text-[var(--text)]">
              {dayDatePill.weekdayLabel}
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <span className="font-medium tabular-nums text-[var(--text-muted)]">
              {dayDatePill.dateLabel}
            </span>
          </time>
        )}

        {!showHireWorkSwitch && sectionLabel && (
          <div className="flex items-center gap-2 text-sm sm:hidden">
            <span className="truncate font-semibold text-[var(--text)]">
              {sectionLabel}
            </span>
          </div>
        )}

        {portal === "admin" && !isHome && sectionLabel && (
          <span className="hidden truncate text-sm font-medium text-[var(--text-muted)] md:inline">
            {sectionLabel}
          </span>
        )}
      </div>

      {/* End: level pill (pro), availability (pro), EN|اردو toggle (immediately before bell), notifications bell, user menu */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
        {portal === "professional" && professionalState === "approved" && (
          <Link
            href="/pro/level"
            aria-label={t("levels.seeLevel")}
            title={t("levels.seeLevel")}
            className={cn(
              "hidden sm:inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
              pathname === "/pro/level"
                ? "border-[var(--accent)] bg-[var(--warning-soft)] text-[var(--warning)]"
                : "border-[var(--accent-border)] bg-[var(--surface-cream)] text-[var(--warning)] hover:border-[var(--accent)] hover:bg-[var(--warning-soft)]"
            )}
          >
            <Star
              className="h-3.5 w-3.5 shrink-0 fill-[var(--accent)] text-[var(--accent-ink)]"
              aria-hidden="true"
            />
            <span>{t("levels.short", { level })}</span>
          </Link>
        )}

        {portal === "professional" && professionalState === "approved" && (
          <div className="hidden sm:inline-flex">
            <ActionMenu
              ariaLabel={t("shell.availability")}
              items={availabilityMenuItems}
              widthClass="w-44"
              trigger={(props) => (
                <button
                  type="button"
                  {...props}
                  disabled={savingAvailability}
                  aria-label={t("shell.availabilityLabel", { status: availLabel })}
                  className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
                >
                  <span
                    className={cn("h-2 w-2 rounded-full", availInfo.dotClass)}
                    aria-hidden="true"
                  />
                  <span className="hidden md:inline">{availLabel}</span>
                  <ChevronDown
                    className={cn(
                      "h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150",
                      props["aria-expanded"] && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>
              )}
            />
          </div>
        )}

        {/* Compact EN | اردو Pill Toggle immediately before the notification bell */}
        <LanguageToggle size="compact" />

        {/* Notifications Bell Popover */}
        <Popover
          open={bellOpen}
          onOpenChange={(nextOpen) => {
            setBellOpen(nextOpen);
            if (nextOpen) {
              ensureRecentNotificationsLoaded();
            }
          }}
          ariaLabel={t("shell.recentNotifications")}
          widthClass="w-80 max-w-[calc(100vw-1.5rem)]"
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={
                unreadNotifications > 0
                  ? t("shell.notificationsUnread", { count: unreadNotifications })
                  : t("shell.notifications")
              }
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <Bell className="h-[18px] w-[18px] sm:h-5 sm:w-5" strokeWidth={1.75} aria-hidden="true" />
              {unreadNotifications > 0 && (
                <CountBadge
                  count={unreadNotifications}
                  className="absolute -end-1 -top-1"
                />
              )}
            </button>
          )}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
            <span className="text-sm font-semibold text-[var(--text)]">
              {t("shell.notifications")}
            </span>
            {(unreadNotifications > 0 ||
              recentNotifications.some((item) => !item.read_at)) && (
              <button
                type="button"
                disabled={markingAllNotificationsRead}
                onClick={() => void markAllNotificationsRead()}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {markingAllNotificationsRead
                    ? t("shell.marking")
                    : t("shell.markAllRead")}
                </span>
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
            {recentNotifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                {t("shell.noNotifications")}
              </p>
            ) : (
              recentNotifications.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  mode={portal === "professional" ? "professional" : "customer"}
                  compact
                  onMarkRead={(id) => void markNotificationRead(id)}
                  onNavigate={() => setBellOpen(false)}
                />
              ))
            )}
          </div>

          {config.notificationsHref && (
            <div className="border-t border-[var(--border)] px-3.5 py-2 text-center">
              <Link
                href={
                  isProApplicationRestricted
                    ? "/dashboard/notifications"
                    : config.notificationsHref
                }
                onClick={() => setBellOpen(false)}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                {t("shell.viewAllNotifications")}
              </Link>
            </div>
          )}
        </Popover>

        {/* User Menu (hidden on mobile when lower tab bar provides direct Profile link) */}
        <div className={cn(!isProApplicationRestricted && "hidden sm:inline-flex")}>
          <ActionMenu
            ariaLabel={t("shell.userMenu")}
            items={userMenuItems}
            widthClass="w-60"
            header={
              <div className="flex items-center gap-2.5">
                <Avatar name={name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--text)]">
                    {name}
                  </p>
                  {email && (
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {email}
                    </p>
                  )}
                </div>
              </div>
            }
            trigger={(props) => (
              <button
                type="button"
                {...props}
                aria-label={t("shell.openUserMenu")}
                className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0 text-sm text-[var(--text)] transition-colors duration-150 hover:bg-[var(--surface-muted)] sm:w-auto sm:gap-1.5 sm:p-1 sm:pe-2"
              >
                <Avatar name={name} size="sm" />
                {portal === "professional" && professionalState === "approved" && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--surface)] sm:hidden",
                      availInfo.dotClass
                    )}
                  />
                )}
                <ChevronDown
                  className={cn(
                    "hidden sm:block h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150",
                    props["aria-expanded"] && "rotate-180"
                  )}
                  aria-hidden="true"
                />
              </button>
            )}
          />
        </div>
      </div>
      </header>
    </div>
  );
});
