export type PortalId = "customer" | "professional" | "admin";

export type NavIconKey =
  | "overview"
  | "professionals"
  | "jobs"
  | "messages"
  | "profile"
  | "opportunities"
  | "offers"
  | "reviews"
  | "performance"
  | "insights"
  | "applications"
  | "disputes"
  | "reports"
  | "users"
  | "categories"
  | "analytics"
  | "audit"
  | "network"
  | "contact";

export interface PortalNavItem {
  label: string;
  href: string;
  icon: NavIconKey;
  exact?: boolean;
}

export interface PortalNavGroup {
  label?: string;
  items: PortalNavItem[];
}

export interface PortalConfig {
  id: PortalId;
  roleLabel: "Admin" | "Customer" | "Professional";
  homeHref: string;
  profileHref: string;
  notificationsHref: string | null;
  contactHref: string | null;
  maxWidthClass: string;
  navGroups: PortalNavGroup[];
  bottomTabs: PortalNavItem[];
}

export const PORTAL_CONFIGS: Record<PortalId, PortalConfig> = {
  customer: {
    id: "customer",
    roleLabel: "Customer",
    homeHref: "/dashboard",
    profileHref: "/dashboard/profile",
    notificationsHref: "/dashboard/notifications",
    contactHref: "/dashboard/contact",
    maxWidthClass: "max-w-[1200px]",
    navGroups: [
      {
        items: [
          { label: "Overview", href: "/dashboard", icon: "overview", exact: true },
          { label: "Find professionals", href: "/dashboard/professionals", icon: "professionals" },
          { label: "My jobs", href: "/dashboard/jobs", icon: "jobs" },
          { label: "Messages", href: "/dashboard/messages", icon: "messages" },
          { label: "Contact Us", href: "/dashboard/contact", icon: "contact" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", href: "/dashboard", icon: "overview", exact: true },
      { label: "Find pros", href: "/dashboard/professionals", icon: "professionals" },
      { label: "My jobs", href: "/dashboard/jobs", icon: "jobs" },
      { label: "Messages", href: "/dashboard/messages", icon: "messages" },
    ],
  },

  professional: {
    id: "professional",
    roleLabel: "Professional",
    homeHref: "/pro",
    profileHref: "/pro/profile",
    notificationsHref: "/pro/notifications",
    contactHref: "/pro/contact",
    maxWidthClass: "max-w-[1200px]",
    navGroups: [
      {
        items: [
          { label: "Overview", href: "/pro", icon: "overview", exact: true },
          { label: "Browse opportunities", href: "/pro/opportunities", icon: "opportunities" },
          { label: "My offers", href: "/pro/offers", icon: "offers" },
          { label: "My jobs", href: "/pro/jobs", icon: "jobs" },
          { label: "Reviews", href: "/pro/reviews", icon: "reviews" },
          { label: "Performance", href: "/pro/performance", icon: "performance" },
          { label: "Insights", href: "/pro/insights", icon: "insights" },
          { label: "Messages", href: "/pro/messages", icon: "messages" },
          { label: "Contact Us", href: "/pro/contact", icon: "contact" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", href: "/pro", icon: "overview", exact: true },
      { label: "Opportunities", href: "/pro/opportunities", icon: "opportunities" },
      { label: "My offers", href: "/pro/offers", icon: "offers" },
      { label: "My jobs", href: "/pro/jobs", icon: "jobs" },
    ],
  },

  admin: {
    id: "admin",
    roleLabel: "Admin",
    homeHref: "/admin",
    profileHref: "/admin/profile",
    notificationsHref: null,
    contactHref: null,
    maxWidthClass: "max-w-[1440px]",
    navGroups: [
      {
        label: "Work",
        items: [
          { label: "Overview", href: "/admin", icon: "overview", exact: true },
          { label: "Applications", href: "/admin/applications", icon: "applications" },
          { label: "Disputes", href: "/admin/disputes", icon: "disputes" },
          { label: "Reports", href: "/admin/reports", icon: "reports" },
        ],
      },
      {
        label: "Manage",
        items: [
          { label: "Users", href: "/admin/users", icon: "users" },
          { label: "Categories", href: "/admin/categories", icon: "categories" },
          { label: "Jobs", href: "/admin/jobs", icon: "jobs" },
        ],
      },
      {
        label: "Insight",
        items: [
          { label: "Analytics", href: "/admin/analytics", icon: "analytics" },
          { label: "Insights", href: "/admin/insights", icon: "insights" },
          { label: "Audit log", href: "/admin/audit", icon: "audit" },
          { label: "Network health", href: "/admin/network", icon: "network" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", href: "/admin", icon: "overview", exact: true },
      { label: "Applications", href: "/admin/applications", icon: "applications" },
      { label: "Users", href: "/admin/users", icon: "users" },
      { label: "Jobs", href: "/admin/jobs", icon: "jobs" },
    ],
  },
};

export function isNavItemActive(item: PortalNavItem, pathname: string): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
