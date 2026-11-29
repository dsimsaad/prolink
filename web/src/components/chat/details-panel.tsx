"use client";

import Link from "next/link";
import { ExternalLink, Flag, MapPin, Phone, ShieldAlert, X } from "lucide-react";
import {
  formatEtaMinutes,
  formatPakistaniPhoneDisplay,
  formatPkr,
} from "@/lib/customer/format";
import { CHAT_PRIVACY_STATEMENT } from "@/lib/chat/config";
import type { ChatConversationDetail } from "@/lib/chat/types";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink, IconButton } from "@/components/ui/button";
import { KeyValueList } from "@/components/ui/key-value-list";
import { StatusChip } from "@/components/ui/status-chip";

interface DetailsPanelProps {
  detail: ChatConversationDetail;
  portal: "customer" | "professional";
  onClose?: () => void;
  onOpenReport: () => void;
}

export function DetailsPanel({
  detail,
  portal,
  onClose,
  onOpenReport,
}: DetailsPanelProps) {
  const jobHref =
    portal === "professional"
      ? `/pro/jobs/${detail.job_id}`
      : `/dashboard/jobs/${detail.job_id}`;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--md-surface)]">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--md-outline-variant)] px-4">
        <h2 className="text-sm font-semibold text-[var(--md-on-surface)]">
          Job &amp; chat details
        </h2>
        {onClose && (
          <IconButton label="Close details panel" tooltip={false} onClick={onClose}>
            <X className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* Other person */}
        <div className="flex items-center gap-3">
          <Avatar name={detail.other_user_name} size="md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[var(--md-on-surface)]">
              {detail.other_user_name}
            </p>
            <p className="text-xs text-[var(--md-on-surface-variant)]">
              {portal === "customer" ? "Assigned professional" : "Customer"}
            </p>
          </div>
        </div>

        {detail.other_user_phone && (
          <a
            href={`tel:${detail.other_user_phone}`}
            className="chat-state-layer inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--md-primary)] bg-[var(--md-primary-container)] px-4 text-sm font-medium text-[var(--md-on-primary-container)]"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">
              {formatPakistaniPhoneDisplay(detail.other_user_phone)}
            </span>
          </a>
        )}

        <hr className="border-[var(--md-outline-variant)]" />

        {/* Job summary */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-sm font-medium text-[var(--md-on-surface)]">
              {detail.job_title}
            </h3>
            <StatusChip status={detail.job_status} />
          </div>

          <KeyValueList
            items={[
              { label: "Area", value: detail.job_area_name },
              ...(detail.agreed_price !== null
                ? [
                    {
                      label: "Agreed price",
                      value: (
                        <span className="tabular-nums font-medium">
                          {formatPkr(detail.agreed_price)}
                        </span>
                      ),
                    },
                  ]
                : []),
              ...(detail.agreed_eta_minutes !== null
                ? [
                    {
                      label: "Agreed arrival",
                      value: formatEtaMinutes(detail.agreed_eta_minutes),
                    },
                  ]
                : []),
            ]}
          />

          <ButtonLink
            href={jobHref}
            variant="secondary"
            size="sm"
            className="w-full"
            icon={<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            View job
          </ButtonLink>
        </div>

        {/* Exact job location (only when readable under can_see_job_location) */}
        {detail.has_readable_location && detail.job_location && (
          <>
            <hr className="border-[var(--md-outline-variant)]" />
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--md-on-surface)]">
                Exact job location
              </p>
              {detail.job_location.address_note && (
                <p className="text-xs text-[var(--md-on-surface-variant)]">
                  {detail.job_location.address_note}
                </p>
              )}
              <Link
                href={jobHref}
                className="chat-state-layer inline-flex h-9 w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--md-outline-variant)] bg-[var(--md-surface)] px-3 text-xs font-medium text-[var(--md-primary)]"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Open location on job page</span>
              </Link>
            </div>
          </>
        )}

        <hr className="border-[var(--md-outline-variant)]" />

        {/* Privacy statement */}
        <div className="rounded-[12px] bg-[var(--md-surface-container)] p-3 text-xs leading-4 text-[var(--md-on-surface-variant)]">
          <div className="flex items-start gap-2">
            <ShieldAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--md-on-surface-variant)]"
              aria-hidden="true"
            />
            <p>{CHAT_PRIVACY_STATEMENT}</p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={onOpenReport}
          className="w-full text-[var(--md-error)] hover:bg-[var(--md-error-container)]"
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
        >
          Report conversation
        </Button>
      </div>
    </div>
  );
}
