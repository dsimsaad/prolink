"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Button, ButtonLink, type ButtonVariant } from "@/components/ui/button";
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
  variant?: ButtonVariant;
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
  actions,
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
  actions?: ReactNode;
  className?: string;
}) {
  const { t } = useLanguage();
  const resolvedTitle = titleKey ? t(titleKey) : title;
  const resolvedDescription = descriptionKey ? t(descriptionKey) : description;
  const hasActions = Boolean(
    actions ||
      primaryAction ||
      secondaryAction ||
      (inlineActions && inlineActions.length > 0) ||
      (moreActions && moreActions.length > 0)
  );

  function renderActionButton(
    action: HeaderAction,
    fallbackVariant: ButtonVariant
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
    <header
      className={cn(
        "flex flex-col gap-3 border-b border-[var(--border)] pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-4 sm:pb-5",
        className
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1 text-[13px] text-[var(--text-muted)]"
          >
            {breadcrumbs.map((crumb, idx) => (
              <span
                key={`${crumb.label}-${idx}`}
                className="inline-flex items-center gap-1"
              >
                {idx > 0 && (
                  <ChevronRight
                    className="rtl-flip h-3.5 w-3.5 shrink-0 text-[var(--border-strong)]"
                    aria-hidden="true"
                  />
                )}
                {crumb.href ? (
                  <Link
                    href={crumb.href}
                    className="text-[var(--text-muted)] transition-colors hover:text-[var(--brand)] hover:underline"
                  >
                    {crumb.labelKey ? t(crumb.labelKey) : crumb.label}
                  </Link>
                ) : (
                  <span className="truncate font-medium text-[var(--text)]">
                    {crumb.labelKey ? t(crumb.labelKey) : crumb.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-bold tracking-tight text-[var(--text)] sm:text-[28px]">
            {resolvedTitle}
          </h1>
          {status}
        </div>

        <div className="flex items-center gap-1.5 pt-0.5" aria-hidden="true">
          <span className="h-1 w-8 rounded-full bg-[var(--brand)]" />
          <span className="h-1 w-4 rounded-full bg-[var(--secondary)]" />
          <span className="h-1 w-1.5 rounded-full bg-[var(--accent)]" />
        </div>

        {resolvedDescription && (
          <p className="max-w-3xl pt-1 text-sm text-[var(--text-muted)]">
            {resolvedDescription}
          </p>
        )}
      </div>

      {hasActions && (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          {actions}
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
                  className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 items-center justify-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--text)] shadow-[0_1px_2px_color-mix(in_srgb,_var(--ink)_7%,_transparent)] transition-all duration-150 hover:border-[var(--brand-soft-border)] hover:bg-[var(--surface-tint)] hover:text-[var(--primary)]"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  <span>{t("common.more")}</span>
                </button>
              )}
            />
          )}
        </div>
      )}
    </header>
  );
}
