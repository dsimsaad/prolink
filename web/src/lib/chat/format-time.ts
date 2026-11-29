const KARACHI_TZ = "Asia/Karachi";

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: KARACHI_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const timeFormatter = new Intl.DateTimeFormat("en-PK", {
  timeZone: KARACHI_TZ,
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const dateHeaderFormatter = new Intl.DateTimeFormat("en-PK", {
  timeZone: KARACHI_TZ,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const shortDateFormatter = new Intl.DateTimeFormat("en-PK", {
  timeZone: KARACHI_TZ,
  day: "numeric",
  month: "short",
});

export function getKarachiDayKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return "";
  return dayKeyFormatter.format(date);
}

export function formatChatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return timeFormatter.format(date);
}

export function formatChatDateSeparator(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const todayKey = getKarachiDayKey(now);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayKey = getKarachiDayKey(yesterday);
  const targetKey = getKarachiDayKey(date);

  if (targetKey === todayKey) return "Today";
  if (targetKey === yesterdayKey) return "Yesterday";
  return dateHeaderFormatter.format(date);
}

export function formatInboxTimestamp(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const todayKey = getKarachiDayKey(now);
  const yesterdayKey = getKarachiDayKey(
    new Date(now.getTime() - 24 * 60 * 60 * 1000)
  );
  const targetKey = getKarachiDayKey(date);

  if (targetKey === todayKey) {
    return timeFormatter.format(date);
  }
  if (targetKey === yesterdayKey) {
    return "Yesterday";
  }
  return shortDateFormatter.format(date);
}
