"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Briefcase,
  CheckCheck,
  ChevronDown,
  Headphones,
  LogOut,
  Menu,
  Shield,
  User,
} from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { siteConfig } from "@/config/site";
import { getCtaConfig } from "@/components/prolink/become-professional-cta";
import type { ProfessionalAvailability } from "@/lib/pro/types";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { CountBadge } from "@/components/ui/badge";
import { IconButton } from "@/components/ui/button";
import { ActionMenu, Popover, type MenuItem } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/tabs";
import { NotificationRow } from "@/components/ui/notification-row";
import { useState } from "react";
import { isNavItemActive, type PortalConfig } from "@/components/shell/portal-config";
import { usePortalViewer } from "@/components/shell/shell-context";

const AVAILABILITY_META: Record<
  ProfessionalAvailability,
  { label: string; dotClass: string }
> = {
  available: { label: "Available", dotClass: "bg-[var(--success)]" },
  busy: { label: "Busy", dotClass: "bg-[var(--warning)]" },
  offline: { label: "Offline", dotClass: "bg-[var(--neutral)]" },
};

function getSectionLabel(config: PortalConfig, pathname: string): string {
  for (const group of config.navGroups) {
    for (const item of group.items) {
      if (isNavItemActive(item, pathname)) {
        return item.label;
      }
    }
  }
  return "";
}

export function TopBar({ config }: { config: PortalConfig }) {
  const pathname = usePathname();
  const [bellOpen, setBellOpen] = useState(false);
  const {
    portal,
    name,
    email,
    role,
    professionalState,
    availability,
    savingAvailability,
    updateAvailability,
    unreadNotifications,
    recentNotifications,
    markingAllNotificationsRead,
    markNotificationRead,
    markAllNotificationsRead,
    setMobileDrawerOpen,
  } = usePortalViewer();

  const showHireWorkSwitch =
    portal === "professional" ||
    (portal === "customer" && professionalState === "approved");

  const sectionLabel = getSectionLabel(config, pathname);
  const isHome = pathname === config.homeHref;

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.replace("/");
  }

  const userMenuItems: MenuItem[] = [
    {
      key: "profile",
      label: "Profile",
      href: config.profileHref,
      icon: <User className="h-4 w-4" />,
    },
  ];

  if (portal !== "admin" && professionalState !== "approved") {
    const cta = getCtaConfig(professionalState, "menu-item");
    userMenuItems.push({
      key: "become-pro",
      label: cta.label,
      href: cta.href,
      icon: <Briefcase className="h-4 w-4" />,
    });
  }

  if (role === "admin" && portal !== "admin") {
    userMenuItems.push({
      key: "admin",
      label: "Admin",
      href: "/admin",
      icon: <Shield className="h-4 w-4" />,
    });
  }

  userMenuItems.push(
    {
      key: "support",
      label: "Support",
      href: `mailto:${siteConfig.supportEmail}`,
      icon: <Headphones className="h-4 w-4" />,
    },
    {
      key: "sign-out",
      label: "Sign out",
      onClick: () => void handleSignOut(),
      icon: <LogOut className="h-4 w-4" />,
      tone: "destructive",
      dividerBefore: true,
    }
  );

  const availInfo = AVAILABILITY_META[availability];
  const availabilityMenuItems: MenuItem[] = (
    ["available", "busy", "offline"] as ProfessionalAvailability[]
  ).map((opt) => ({
    key: opt,
    label: AVAILABILITY_META[opt].label,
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
  }));

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/90 px-4 shadow-[0_1px_12px_-4px_rgba(12,42,27,0.06)] backdrop-blur-md sm:px-6 lg:px-8">
      {/* Left: mobile menu button, Hire|Work switch, and section label */}
      <div className="flex min-w-0 items-center gap-3">
        <IconButton
          label="Open navigation menu"
          variant="secondary"
          tooltip={false}
          onClick={() => setMobileDrawerOpen(true)}
          className="sm:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </IconButton>

        {showHireWorkSwitch && (
          <SegmentedControl
            ariaLabel="Workspace mode"
            options={[
              {
                key: "hire",
                label: "Hire",
                href: "/dashboard",
                active: portal === "customer",
              },
              {
                key: "work",
                label: "Work",
                href: "/pro",
                active: portal === "professional",
              },
            ]}
          />
        )}

        {!showHireWorkSwitch && sectionLabel && (
          <div className="flex items-center gap-2 text-sm sm:hidden">
            <span className="truncate font-semibold text-[var(--text)]">
              {sectionLabel}
            </span>
          </div>
        )}

        {portal === "admin" && !isHome && sectionLabel && (
          <span className="hidden truncate text-sm font-medium text-[var(--text-muted)] sm:inline">
            {sectionLabel}
          </span>
        )}
      </div>

      {/* Right: availability (pro), notifications bell, user menu */}
      <div className="flex items-center gap-2 sm:gap-3">
        {portal === "professional" && (
          <ActionMenu
            ariaLabel="Work availability"
            items={availabilityMenuItems}
            widthClass="w-44"
            trigger={(props) => (
              <button
                type="button"
                {...props}
                disabled={savingAvailability}
                aria-label={`Availability: ${availInfo.label}`}
                className="inline-flex min-h-[40px] sm:min-h-0 sm:h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <span
                  className={cn("h-2 w-2 rounded-full", availInfo.dotClass)}
                  aria-hidden="true"
                />
                <span className="hidden md:inline">{availInfo.label}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              </button>
            )}
          />
        )}

        {/* Notifications Bell Popover */}
        <Popover
          open={bellOpen}
          onOpenChange={setBellOpen}
          ariaLabel="Recent notifications"
          widthClass="w-80 max-w-[calc(100vw-2rem)]"
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label={
                unreadNotifications > 0
                  ? `Notifications (${unreadNotifications} unread)`
                  : "Notifications"
              }
              className="relative inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
            >
              <Bell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              {unreadNotifications > 0 && (
                <CountBadge
                  count={unreadNotifications}
                  className="absolute -right-1 -top-1"
                />
              )}
            </button>
          )}
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
            <span className="text-sm font-semibold text-[var(--text)]">
              Notifications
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
                  {markingAllNotificationsRead ? "Marking..." : "Mark all as read"}
                </span>
              </button>
            )}
          </div>

          <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
            {recentNotifications.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                No notifications yet.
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
                href={config.notificationsHref}
                onClick={() => setBellOpen(false)}
                className="text-xs font-medium text-[var(--primary)] hover:underline"
              >
                View all notifications
              </Link>
            </div>
          )}
        </Popover>

        {/* User Menu */}
        <ActionMenu
          ariaLabel="User menu"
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
              aria-label="Open user menu"
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 pr-2 text-sm text-[var(--text)] hover:bg-[var(--surface-muted)]"
            >
              <Avatar name={name} size="sm" />
              <ChevronDown
                className="h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </button>
          )}
        />
      </div>
    </header>
  );
}
