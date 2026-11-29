"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { CountBadge } from "@/components/ui/badge";
import { Drawer } from "@/components/ui/drawer";
import { InlineAlert } from "@/components/ui/inline-alert";
import {
  isNavItemActive,
  PORTAL_CONFIGS,
  type PortalId,
} from "@/components/shell/portal-config";
import { usePortalViewer } from "@/components/shell/shell-context";
import { NavIcon, Sidebar, SidebarNavList } from "@/components/shell/sidebar";
import { TopBar } from "@/components/shell/top-bar";

export function AppShellFrame({
  portal,
  children,
}: {
  portal: PortalId;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const config = PORTAL_CONFIGS[portal];
  const {
    availability,
    unreadMessages,
    mobileDrawerOpen,
    setMobileDrawerOpen,
  } = usePortalViewer();

  const isMessagesWorkspace =
    pathname === "/dashboard/messages" ||
    pathname.startsWith("/dashboard/messages/") ||
    pathname === "/pro/messages" ||
    pathname.startsWith("/pro/messages/");

  const messagesInBottomTabs = config.bottomTabs.some(
    (t) => t.icon === "messages"
  );

  return (
    <div
      className={cn(
        "portal-root flex flex-col sm:h-screen sm:flex-row sm:overflow-hidden",
        isMessagesWorkspace ? "h-dvh overflow-hidden" : "min-h-screen"
      )}
    >
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-[var(--surface)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--text)] focus:shadow-[var(--shadow-popover)]"
      >
        Skip to main content
      </a>

      <Sidebar config={config} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopBar config={config} />

        <main
          id="dashboard-main"
          tabIndex={-1}
          className={cn(
            "relative z-0 flex-1 focus:outline-none",
            isMessagesWorkspace
              ? "h-[calc(100dvh-4rem)] overflow-hidden pb-16 sm:pb-0"
              : "overflow-y-auto pb-20 sm:pb-0"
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
              {portal === "professional" && availability !== "available" && (
                <div className="mb-5">
                  <InlineAlert tone="warning" role="status">
                    While {availability}, you will not be matched or notified when
                    new customer jobs are posted.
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
      <Drawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        title={
          <Image
            src="/images/logo.png"
            alt="ProLink"
            width={116}
            height={32}
            className="h-7 w-auto object-contain"
          />
        }
      >
        <SidebarNavList
          config={config}
          onSelect={() => setMobileDrawerOpen(false)}
        />
      </Drawer>

      {/* Mobile Bottom Tab Bar (max 5 items: 4 main + More) */}
      <nav
        aria-label={`${config.roleLabel} quick navigation`}
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[var(--border)] bg-[var(--surface)] px-1 sm:hidden"
      >
        {config.bottomTabs.map((item) => {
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
              <span className="truncate max-w-full">{item.label}</span>
              {badgeCount > 0 && (
                <CountBadge
                  count={badgeCount}
                  label={`${badgeCount} unread messages`}
                  className="absolute right-2 top-0.5 scale-90"
                />
              )}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-expanded={mobileDrawerOpen}
          className="relative flex min-h-[44px] min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
        >
          <MoreHorizontal className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>More</span>
          {!messagesInBottomTabs && unreadMessages > 0 && (
            <CountBadge
              count={unreadMessages}
              label={`${unreadMessages} unread messages`}
              className="absolute right-2 top-0.5 scale-90"
            />
          )}
        </button>
      </nav>
    </div>
  );
}
