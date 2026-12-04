"use client";

import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Flag,
  Info,
  MoreVertical,
  Phone,
  Search,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { ActionMenu, type MenuItem } from "@/components/ui/popover";
import type { ChatConversationDetail } from "@/lib/chat/types";
import { useLanguage } from "@/lib/i18n/LanguageContext";

interface ThreadHeaderProps {
  detail: ChatConversationDetail;
  portal: "customer" | "professional";
  otherOnline: boolean;
  searchOpen: boolean;
  detailsOpen: boolean;
  diagnosticsEnabled?: boolean;
  onBack: () => void;
  onToggleSearch: () => void;
  onToggleDetails: () => void;
  onOpenReport: () => void;
  onOpenDiagnostics?: () => void;
}

export function ThreadHeader({
  detail,
  portal,
  otherOnline,
  searchOpen,
  detailsOpen,
  diagnosticsEnabled = false,
  onBack,
  onToggleSearch,
  onToggleDetails,
  onOpenReport,
  onOpenDiagnostics,
}: ThreadHeaderProps) {
  const { t, pick } = useLanguage();
  const jobHref =
    portal === "professional"
      ? `/pro/jobs/${detail.job_id}`
      : `/dashboard/jobs/${detail.job_id}`;

  const menuItems: MenuItem[] = [
    {
      key: "report",
      label: pick("Report conversation", "گفتگو رپورٹ کریں"),
      icon: <Flag className="h-4 w-4" aria-hidden="true" />,
      tone: "destructive",
      onClick: onOpenReport,
    },
  ];

  if (diagnosticsEnabled && onOpenDiagnostics) {
    menuItems.push({
      key: "network",
      label: pick("Network", "نیٹ ورک"),
      icon: <Activity className="h-4 w-4" aria-hidden="true" />,
      onClick: onOpenDiagnostics,
    });
  }

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <IconButton
          label={t("common.back")}
          tooltip={false}
          onClick={onBack}
          className="lg:hidden"
        >
          <ArrowLeft className="rtl-flip h-5 w-5" aria-hidden="true" />
        </IconButton>

        <Avatar name={detail.other_user_name} size="md" />

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-medium leading-5 text-[var(--md-on-surface)]">
              {detail.other_user_name}
            </h2>
            {otherOnline && (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs leading-4 text-[var(--success)]">
                <span
                  className="h-2 w-2 rounded-full bg-[var(--success)]"
                  aria-hidden="true"
                />
                <span>{t("chat.online")}</span>
              </span>
            )}
          </div>
          <Link
            href={jobHref}
            className="block truncate text-xs leading-4 text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)] hover:underline"
          >
            {detail.job_title}
          </Link>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {detail.other_user_phone && (
          <a
            href={`tel:${detail.other_user_phone}`}
            aria-label={`Call ${detail.other_user_name}`}
            title={`Call ${detail.other_user_name}`}
            className="chat-state-layer inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-primary)]"
          >
            <Phone className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </a>
        )}

        <IconButton
          label="Search in conversation"
          aria-pressed={searchOpen}
          onClick={onToggleSearch}
          className={cn(
            searchOpen &&
              "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
          )}
        >
          <Search className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </IconButton>

        <IconButton
          label="Conversation details"
          aria-pressed={detailsOpen}
          onClick={onToggleDetails}
          className={cn(
            detailsOpen &&
              "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
          )}
        >
          <Info className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </IconButton>

        <ActionMenu
          ariaLabel="Conversation actions"
          items={menuItems}
          widthClass="w-52"
          trigger={(props) => (
            <button
              type="button"
              {...props}
              aria-label="More conversation options"
              className="chat-state-layer inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--md-on-surface-variant)] hover:text-[var(--md-on-surface)]"
            >
              <MoreVertical
                className="h-5 w-5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          )}
        />
      </div>
    </header>
  );
}
