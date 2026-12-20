export type BanDurationKey = "2h" | "1d" | "3d" | "1w" | "1m" | "permanent";

export interface BanDurationOption {
  key: BanDurationKey;
  label: string;
  shortLabel: string;
  durationMs: number | null;
}

export const BAN_DURATION_OPTIONS: readonly BanDurationOption[] = [
  { key: "2h", label: "2 hours", shortLabel: "2 hours", durationMs: 2 * 60 * 60 * 1000 },
  { key: "1d", label: "1 day", shortLabel: "1 day", durationMs: 24 * 60 * 60 * 1000 },
  { key: "3d", label: "3 days", shortLabel: "3 days", durationMs: 3 * 24 * 60 * 60 * 1000 },
  { key: "1w", label: "1 week", shortLabel: "1 week", durationMs: 7 * 24 * 60 * 60 * 1000 },
  { key: "1m", label: "1 month", shortLabel: "1 month", durationMs: 30 * 24 * 60 * 60 * 1000 },
  { key: "permanent", label: "Permanent ban", shortLabel: "Permanent", durationMs: null },
] as const;

const UNTIL_MARKER_REGEX = /\[until:\s*([^\]]+)\]/i;

export function getBanDurationOption(key: BanDurationKey): BanDurationOption {
  return (
    BAN_DURATION_OPTIONS.find((opt) => opt.key === key) ??
    BAN_DURATION_OPTIONS[1]
  );
}

export function computeSuspendedUntilIso(
  duration: BanDurationKey,
  nowMs: number = Date.now()
): string | null {
  const opt = getBanDurationOption(duration);
  if (opt.durationMs === null) return null;
  return new Date(nowMs + opt.durationMs).toISOString();
}

export function extractSuspendedUntil(
  suspendedUntil?: string | null,
  suspendedReason?: string | null
): string | null {
  if (typeof suspendedUntil === "string" && suspendedUntil.trim()) {
    return suspendedUntil.trim();
  }
  if (typeof suspendedReason === "string") {
    const match = suspendedReason.match(UNTIL_MARKER_REGEX);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (!Number.isNaN(Date.parse(candidate))) {
        return candidate;
      }
    }
  }
  return null;
}

export function stripSuspendedUntilMarker(reason?: string | null): string {
  if (!reason) return "";
  return reason.replace(UNTIL_MARKER_REGEX, "").replace(/\s{2,}/g, " ").trim();
}

export function isAccountEffectivelySuspended(
  isSuspended: boolean | null | undefined,
  suspendedUntil?: string | null,
  suspendedReason?: string | null
): boolean {
  if (!isSuspended) return false;
  const untilIso = extractSuspendedUntil(suspendedUntil, suspendedReason);
  if (!untilIso) return true;
  const untilMs = Date.parse(untilIso);
  if (Number.isNaN(untilMs)) return true;
  return untilMs > Date.now();
}

export function formatBanNotice(
  reason?: string | null,
  suspendedUntil?: string | null
): string {
  const cleanReason = stripSuspendedUntilMarker(reason);
  const untilIso = extractSuspendedUntil(suspendedUntil, reason);
  if (untilIso) {
    const untilDate = new Date(untilIso);
    if (!Number.isNaN(untilDate.getTime())) {
      const formattedUntil = new Intl.DateTimeFormat("en-PK", {
        timeZone: "Asia/Karachi",
        dateStyle: "medium",
        timeStyle: "short",
      }).format(untilDate);
      return cleanReason
        ? `Your account is suspended until ${formattedUntil} PKT: ${cleanReason}`
        : `Your account is suspended until ${formattedUntil} PKT.`;
    }
  }
  return cleanReason
    ? `Your account has been suspended: ${cleanReason}`
    : "Your account has been suspended. Please contact support.";
}
