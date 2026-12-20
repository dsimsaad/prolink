"use client";

import { memo } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckSquare,
  Compass,
  FileText,
  FolderTree,
  History,
  Headphones,
  Layers,
  LayoutDashboard,
  LineChart,
  Mail,
  MessageSquare,
  MessageSquareText,
  ScrollText,
  User,
  UserSearch,
  Users,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { CountBadge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import {
  isNavItemActive,
  type NavIconKey,
  type PortalConfig,
} from "@/components/shell/portal-config";
import { usePortalViewer } from "@/components/shell/shell-context";
import { useLanguage } from "@/lib/i18n/LanguageContext";

export function NavIcon({
  iconKey,
  className,
}: {
  iconKey: NavIconKey;
  className?: string;
}) {
  const props = {
    className: cn("h-5 w-5 shrink-0", className),
    strokeWidth: 1.75,
    "aria-hidden": true as const,
  };

  switch (iconKey) {
    case "overview":
      return <LayoutDashboard {...props} />;
    case "professionals":
      return <UserSearch {...props} />;
    case "jobs":
      return <Briefcase {...props} />;
    case "messages":
      return <MessageSquare {...props} />;
    case "profile":
      return <User {...props} />;
    case "opportunities":
      return <Compass {...props} />;
    case "offers":
      return <FileText {...props} />;
    case "reviews":
      return <MessageSquareText {...props} />;
    case "performance":
      return <BarChart3 {...props} />;
    case "insights":
      return <LineChart {...props} />;
    case "modelInsights":
      return <Layers {...props} />;
    case "applications":
      return <CheckSquare {...props} />;
    case "disputes":
      return <AlertTriangle {...props} />;
    case "reports":
      return <Activity {...props} />;
    case "users":
      return <Users {...props} />;
    case "categories":
      return <FolderTree {...props} />;
    case "analytics":
      return <BarChart3 {...props} />;
    case "audit":
      return <ScrollText {...props} />;
    case "contact":
      return <Mail {...props} />;
    case "support":
      return <Headphones {...props} />;
    case "activity":
      return <History {...props} />;
  }
}

export function SidebarNavList({
  config,
  collapsed = false,
  responsive = false,
  onSelect,
}: {
  config: PortalConfig;
  collapsed?: boolean;
  responsive?: boolean;
  onSelect?: () => void;
}) {
  const pathname = usePathname();
  const { unreadMessages, unreadSupport, openDisputes } = usePortalViewer();
  const { t, isRtl } = useLanguage();
  const totalItems = config.navGroups.reduce(
    (sum, group) => sum + group.items.length,
    0
  );
  const showGroupLabels = totalItems > 7 && !collapsed;

  return (
    <nav
      aria-label={`${t(config.roleLabelKey)} ${t("nav.mainNavigation")}`}
      className={showGroupLabels ? "space-y-4" : "space-y-1"}
    >
      {config.navGroups.map((group, idx) => (
        <div key={group.label ?? idx} className="space-y-1">
          {showGroupLabels && (group.labelKey || group.label) && (
            <p
              className={cn(
                "px-3 pb-1 pt-2 text-xs font-medium text-[var(--sidebar-muted)]",
                responsive && "hidden lg:block"
              )}
            >
              {group.labelKey ? t(group.labelKey) : group.label}
            </p>
          )}
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isNavItemActive(item, pathname);
              const itemLabel = t(item.labelKey);
              const badgeCount =
                item.icon === "messages" && unreadMessages > 0
                  ? unreadMessages
                  : item.icon === "support" && unreadSupport > 0
                    ? unreadSupport
                    : item.icon === "disputes" && openDisputes > 0
                      ? openDisputes
                      : 0;
              const badgeLabel =
                item.icon === "support"
                  ? t("shell.unreadSupport", { count: badgeCount })
                  : item.icon === "disputes"
                    ? t("shell.openDisputes", { count: badgeCount })
                    : t("shell.unreadMessages", { count: badgeCount });
              const link = (
                <Link
                  href={item.href}
                  onClick={onSelect}
                  title={responsive ? itemLabel : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex h-10 items-center rounded-full text-sm transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]",
                    responsive
                      ? "mx-auto w-10 justify-center px-0 lg:mx-0 lg:w-full lg:justify-start lg:gap-3 lg:px-3.5"
                      : collapsed
                        ? "mx-auto w-10 justify-center px-0"
                        : "gap-3 px-3.5",
                    active
                      ? "bg-[var(--brand-soft)] font-semibold text-[var(--brand)] ring-1 ring-[var(--brand)]/15 shadow-xs"
                      : "font-medium text-[var(--sidebar-text)] ltr:hover:translate-x-0.5 rtl:hover:-translate-x-0.5 hover:bg-[var(--surface-muted)] hover:text-[var(--brand)]"
                  )}
                >
                  <NavIcon
                    iconKey={item.icon}
                    className={cn(
                      "transition-colors duration-150",
                      active
                        ? "text-[var(--brand)]"
                        : "text-[var(--sidebar-muted)] group-hover:text-[var(--brand)]"
                    )}
                  />
                  {!collapsed && (
                    <span className={cn("truncate", responsive && "hidden lg:inline")}>
                      {itemLabel}
                    </span>
                  )}
                  {!collapsed && badgeCount > 0 && (
                    <CountBadge
                      count={badgeCount}
                      label={badgeLabel}
                      className={cn(
                        "ms-auto",
                        responsive &&
                          "absolute -end-0.5 -top-0.5 scale-90 lg:static lg:ms-auto lg:scale-100"
                      )}
                    />
                  )}
                  {collapsed && badgeCount > 0 && (
                    <CountBadge
                      count={badgeCount}
                      label={badgeLabel}
                      className="absolute -end-0.5 -top-0.5 scale-90"
                    />
                  )}
                  {collapsed && <span className="sr-only">{itemLabel}</span>}
                </Link>
              );

              return (
                <li key={item.href}>
                  {collapsed ? (
                    <Tooltip
                      label={itemLabel}
                      side={isRtl ? "left" : "right"}
                      className="w-full"
                    >
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export const Sidebar = memo(function Sidebar({ config }: { config: PortalConfig }) {
  const { t } = useLanguage();
  return (
    <aside
      aria-label={`ProLink ${t(config.roleLabelKey)}`}
      className="hidden sm:flex w-[72px] lg:w-64 shrink-0 flex-col border-e border-[var(--sidebar-border)] bg-[var(--sidebar-bg)]"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Brand logo */}
        <div className="flex h-[72px] shrink-0 items-center justify-center border-b border-[var(--border)] px-4 lg:justify-start">
          <Link
            href={config.homeHref}
            aria-label={`ProLink ${config.roleLabel}`}
            className="flex flex-col items-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            {/* Expanded logo */}
            <span className="hidden lg:block">
              <Image
                src="/images/logo.png?v=6"
                alt="ProLink"
                width={185}
                height={72}
                sizes="185px"
                quality={75}
                className="h-12 w-auto object-contain"
              />
            </span>

            {/* Rail icon logo */}
            <span className="block lg:hidden">
              <Image
                src="/icon.png?v=6"
                alt="ProLink"
                width={42}
                height={42}
                sizes="42px"
                quality={75}
                className="h-10 w-10 rounded-full object-contain"
              />
            </span>
          </Link>
        </div>

        {/* Navigation list (single responsive DOM tree) */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          <SidebarNavList config={config} responsive />
        </div>
      </div>
    </aside>
  );
});
