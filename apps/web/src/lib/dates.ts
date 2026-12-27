// Dates are "YYYY-MM-DD" strings in India time, so they compare correctly as text.

const IST = "Asia/Kolkata";
const dayParts = new Intl.DateTimeFormat("en-US", { timeZone: IST, year: "numeric", month: "2-digit", day: "2-digit" });

// Today's date in India, whatever time zone the phone is set to.
export function todayIST(): string {
  const p = Object.fromEntries(dayParts.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

function toUtc(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(day: string, days: number): string {
  return new Date(toUtc(day) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export function isValidDay(day: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day;
}

const short = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const withYear = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "2027-01-05" -> "5 Jan", or "5 Jan 2027" when it is not this year.
export function formatDay(day: string, today = todayIST()): string {
  const format = day.slice(0, 4) === today.slice(0, 4) ? short : withYear;
  return format.format(new Date(`${day}T00:00:00Z`));
}

// "Today", "Tomorrow", "Yesterday", "3 days late" or "5 Jan".
export function dueLabel(day: string, today = todayIST()): string {
  const diff = daysBetween(today, day);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff < 0) return `${-diff} days late`;
  return formatDay(day, today);
}

const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: IST,
});

// A timestamp in India time: "28 Dec, 2:15 pm"
export function formatTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

// The India date of a timestamp: "2026-12-28T20:00:00Z" -> "2026-12-29"
export function dayOf(iso: string): string {
  const p = Object.fromEntries(dayParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export type DueGroup = "overdue" | "today" | "week" | "later";

export const DUE_GROUPS: { id: DueGroup; title: string }[] = [
  { id: "overdue", title: "Overdue" },
  { id: "today", title: "Today" },
  { id: "week", title: "This week" },
  { id: "later", title: "Later" },
];

// "This week" means the next 7 days.
export function dueGroup(day: string, today: string): DueGroup {
  if (day < today) return "overdue";
  if (day === today) return "today";
  if (day <= addDays(today, 7)) return "week";
  return "later";
}
