import type { TranslationKey } from "@/lib/i18n/en";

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
  | "modelInsights"
  | "applications"
  | "disputes"
  | "reports"
  | "users"
  | "categories"
  | "analytics"
  | "audit"
  | "network"
  | "contact"
  | "support"
  | "activity";

export interface PortalNavItem {
  label: string;
  labelKey: TranslationKey;
  href: string;
  icon: NavIconKey;
  exact?: boolean;
}

export interface PortalNavGroup {
  label?: string;
  labelKey?: TranslationKey;
  items: PortalNavItem[];
}

export interface PortalConfig {
  id: PortalId;
  roleLabel: "Admin" | "Customer" | "Professional";
  roleLabelKey: TranslationKey;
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
    roleLabelKey: "shell.role.Customer",
    homeHref: "/dashboard",
    profileHref: "/dashboard/profile",
    notificationsHref: "/dashboard/notifications",
    contactHref: "/dashboard/contact",
    maxWidthClass: "max-w-[1200px]",
    navGroups: [
      {
        items: [
          { label: "Overview", labelKey: "shell.nav.overview", href: "/dashboard", icon: "overview", exact: true },
          { label: "Find professionals", labelKey: "shell.nav.findProfessionals", href: "/dashboard/professionals", icon: "professionals" },
          { label: "My jobs", labelKey: "shell.nav.myJobs", href: "/dashboard/jobs", icon: "jobs" },
          { label: "Messages", labelKey: "shell.nav.messages", href: "/dashboard/messages", icon: "messages" },
          { label: "Activity history", labelKey: "shell.nav.activityHistory", href: "/dashboard/activity", icon: "activity" },
          { label: "Contact Us", labelKey: "shell.nav.contactUs", href: "/dashboard/contact", icon: "contact" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", labelKey: "shell.nav.overview", href: "/dashboard", icon: "overview", exact: true },
      { label: "Find pros", labelKey: "shell.nav.findPros", href: "/dashboard/professionals", icon: "professionals" },
      { label: "My jobs", labelKey: "shell.nav.myJobs", href: "/dashboard/jobs", icon: "jobs" },
      { label: "Messages", labelKey: "shell.nav.messages", href: "/dashboard/messages", icon: "messages" },
    ],
  },

  professional: {
    id: "professional",
    roleLabel: "Professional",
    roleLabelKey: "shell.role.Professional",
    homeHref: "/pro",
    profileHref: "/pro/profile",
    notificationsHref: "/pro/notifications",
    contactHref: "/pro/contact",
    maxWidthClass: "max-w-[1200px]",
    navGroups: [
      {
        items: [
          { label: "Overview", labelKey: "shell.nav.overview", href: "/pro", icon: "overview", exact: true },
          { label: "Browse opportunities", labelKey: "shell.nav.browseOpportunities", href: "/pro/opportunities", icon: "opportunities" },
          { label: "My offers", labelKey: "shell.nav.myOffers", href: "/pro/offers", icon: "offers" },
          { label: "My jobs", labelKey: "shell.nav.myJobs", href: "/pro/jobs", icon: "jobs" },
          { label: "Reviews", labelKey: "shell.nav.reviews", href: "/pro/reviews", icon: "reviews" },
          { label: "Performance", labelKey: "shell.nav.performance", href: "/pro/performance", icon: "performance" },
          { label: "Insights", labelKey: "shell.nav.insights", href: "/pro/insights", icon: "insights" },
          { label: "Messages", labelKey: "shell.nav.messages", href: "/pro/messages", icon: "messages" },
          { label: "Activity history", labelKey: "shell.nav.activityHistory", href: "/pro/activity", icon: "activity" },
          { label: "Contact Us", labelKey: "shell.nav.contactUs", href: "/pro/contact", icon: "contact" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", labelKey: "shell.nav.overview", href: "/pro", icon: "overview", exact: true },
      { label: "Opportunities", labelKey: "shell.nav.opportunities", href: "/pro/opportunities", icon: "opportunities" },
      { label: "My offers", labelKey: "shell.nav.myOffers", href: "/pro/offers", icon: "offers" },
      { label: "My jobs", labelKey: "shell.nav.myJobs", href: "/pro/jobs", icon: "jobs" },
    ],
  },

  admin: {
    id: "admin",
    roleLabel: "Admin",
    roleLabelKey: "shell.role.Admin",
    homeHref: "/admin",
    profileHref: "/admin/profile",
    notificationsHref: null,
    contactHref: null,
    maxWidthClass: "max-w-[1440px]",
    navGroups: [
      {
        label: "Work",
        labelKey: "shell.group.work",
        items: [
          { label: "Overview", labelKey: "shell.nav.overview", href: "/admin", icon: "overview", exact: true },
          { label: "Applications", labelKey: "shell.nav.applications", href: "/admin/applications", icon: "applications" },
          { label: "Disputes", labelKey: "shell.nav.disputes", href: "/admin/disputes", icon: "disputes" },
          { label: "Reports", labelKey: "shell.nav.reports", href: "/admin/reports", icon: "reports" },
          { label: "Support", labelKey: "shell.nav.support", href: "/admin/support", icon: "support" },
        ],
      },
      {
        label: "Manage",
        labelKey: "shell.group.manage",
        items: [
          { label: "Users", labelKey: "shell.nav.users", href: "/admin/users", icon: "users" },
          { label: "Categories", labelKey: "shell.nav.categories", href: "/admin/categories", icon: "categories" },
          { label: "Jobs", labelKey: "shell.nav.jobs", href: "/admin/jobs", icon: "jobs" },
        ],
      },
      {
        label: "Insight",
        labelKey: "shell.group.insight",
        items: [
          { label: "Analytics", labelKey: "shell.nav.analytics", href: "/admin/analytics", icon: "analytics" },
          { label: "Market insights", labelKey: "shell.nav.marketInsights", href: "/admin/market-insights", icon: "insights" },
          { label: "Insights", labelKey: "shell.nav.adminInsights", href: "/admin/insights", icon: "modelInsights" },
          { label: "Audit log", labelKey: "shell.nav.auditLog", href: "/admin/audit", icon: "audit" },
          { label: "Network health", labelKey: "shell.nav.networkHealth", href: "/admin/network", icon: "network" },
        ],
      },
    ],
    bottomTabs: [
      { label: "Overview", labelKey: "shell.nav.overview", href: "/admin", icon: "overview", exact: true },
      { label: "Applications", labelKey: "shell.nav.applications", href: "/admin/applications", icon: "applications" },
      { label: "Users", labelKey: "shell.nav.users", href: "/admin/users", icon: "users" },
      { label: "Jobs", labelKey: "shell.nav.jobs", href: "/admin/jobs", icon: "jobs" },
    ],
  },
};

export function isNavItemActive(item: PortalNavItem, pathname: string): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
