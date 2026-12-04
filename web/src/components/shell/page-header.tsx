"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button, ButtonLink } from "@/components/ui/button";
import { ActionMenu, type MenuItem } from "@/components/ui/popover";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { TranslationKey } from "@/lib/i18n/en";

export interface BreadcrumbItem {
  label: string;
  labelKey?: TranslationKey;
  href?: string;
}

export interface HeaderAction {
  label: string;
  labelKey?: TranslationKey;
  href?: string;
  onClick?: () => void;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "destructive";
}

export function PageHeader({
  title,
  titleKey,
  description,
  descriptionKey,
  breadcrumbs,
  status,
  primaryAction,
  secondaryAction,
  inlineActions,
  moreActions,
  className,
}: {
  title: string;
  titleKey?: TranslationKey;
  description?: string;
  descriptionKey?: TranslationKey;
  breadcrumbs?: BreadcrumbItem[];
  status?: ReactNode;
  primaryAction?: HeaderAction;
  secondaryAction?: HeaderAction;
  inlineActions?: HeaderAction[];
  moreActions?: MenuItem[];
  className?: string;
}) {
  const { t } = useLanguage();
  const resolvedTitle = titleKey ? t(titleKey) : title;
  const resolvedDescription = descriptionKey ? t(descriptionKey) : description;
  const hasActions = Boolean(
    primaryAction ||
      secondaryAction ||
      (inlineActions && inlineActions.length > 0) ||
      (moreActions && moreActions.length > 0)
  );

  function renderActionButton(
    action: HeaderAction,
    fallbackVariant: "primary" | "secondary" | "destructive"
  ) {
    const variant = action.variant ?? fallbackVariant;
    const actionLabel = action.labelKey ? t(action.labelKey) : action.label;
    if (action.href) {
      return (
        <ButtonLink href={action.href} variant={variant} icon={action.icon}>
          {actionLabel}
        </ButtonLink>
      );
    }
    return (
      <Button
        variant={variant}
        onClick={action.onClick}
        loading={action.loading}
        disabled={action.disabled}
        icon={action.icon}
      >
        {actionLabel}
      </Button>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      {hasActions && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {secondaryAction && renderActionButton(secondaryAction, "secondary")}
          {primaryAction && renderActionButton(primaryAction, "primary")}
          {inlineActions?.map((action) => (
            <span key={action.label}>{renderActionButton(action, "secondary")}</span>
          ))}
          {moreActions && moreActions.length > 0 && (
            <ActionMenu
              ariaLabel={t("common.moreActions")}
              items={moreActions}
              trigger={(props) => (
                <button
                  type="button"
                  {...props}
                  aria-label={t("common.moreActions")}
                  className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-muted)]"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>{t("common.more")}</span>
                </button>
              )}
            />
          )}
        </div>
      )}

      <section className="relative overflow-hidden rounded-[var(--radius-dialog)] bg-gradient-to-br from-[#0B5632] via-[#0F6B3E] to-[#0D7A6F] p-5 text-[#FFFFFF] shadow-[0_14px_32px_-12px_rgba(11,86,50,0.28)] sm:p-6">
        <div
          aria-hidden="true"
          className="dash-orb-float pointer-events-none absolute -end-12 -top-12 h-44 w-44 rounded-full bg-[#F59E0B]/20"
        />
        <div
          aria-hidden="true"
          className="dash-orb-float-slow pointer-events-none absolute -bottom-16 start-1/3 h-36 w-36 rounded-full bg-[#34D399]/18"
        />

        <div className="relative min-w-0 space-y-1.5">
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1 text-[13px] text-[#D1FAE5]"
            >
              {breadcrumbs.map((crumb, idx) => (
                <span
                  key={`${crumb.label}-${idx}`}
                  className="inline-flex items-center gap-1"
                >
                  {idx > 0 && (
                    <ChevronRight
                      className="rtl-flip h-3.5 w-3.5 shrink-0 text-[#A7F3D0]"
                      aria-hidden="true"
                    />
                  )}
                  {crumb.href ? (
                    <Link
                      href={crumb.href}
                      style={{ color: "#D1FAE5" }}
                      className="hover:underline"
                    >
                      {crumb.labelKey ? t(crumb.labelKey) : crumb.label}
                    </Link>
                  ) : (
                    <span
                      className="truncate font-medium"
                      style={{ color: "#FFFFFF" }}
                    >
                      {crumb.labelKey ? t(crumb.labelKey) : crumb.label}
                    </span>
                  )}
                </span>
              ))}
            </nav>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-[#FFFFFF] sm:text-[28px]">
              {resolvedTitle}
            </h1>
            {status}
          </div>

          {resolvedDescription && (
            <p className="max-w-3xl text-sm text-[#E6F4EA]">{resolvedDescription}</p>
          )}
        </div>
      </section>
    </div>
  );
}
