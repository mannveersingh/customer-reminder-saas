// Opening hours of a shop, in India time. "09:00" and "21:30"; weekly_off: 0 = Sunday.
export type Hours = { opens_at: string | null; closes_at: string | null; weekly_off: number | null };

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

// "09:00" -> "9 am", "21:30:00" -> "9:30 pm"
export function formatHour(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

export function hoursText(h: Hours): string | null {
  if (!h.opens_at || !h.closes_at) return null;
  const off = h.weekly_off === null ? "" : ` · ${DAYS[h.weekly_off]} band`;
  return `${formatHour(h.opens_at)} – ${formatHour(h.closes_at)}${off}`;
}

// Is it inside the shop's hours right now? True when no hours are set. A shop that closes
// after midnight (18:00 to 02:00) counts as open until then.
export function inHours(h: Hours, now = new Date()): boolean {
  const ist = new Date(now.getTime() + 330 * 60_000); // India is UTC+5:30 all year
  const today = ist.getUTCDay();
  const time = ist.toISOString().slice(11, 16);
  if (!h.opens_at || !h.closes_at) return h.weekly_off !== today;
  const opens = h.opens_at.slice(0, 5);
  const closes = h.closes_at.slice(0, 5);
  if (opens < closes) return h.weekly_off !== today && time >= opens && time < closes;
  if (time >= opens) return h.weekly_off !== today;
  return time < closes && h.weekly_off !== (today + 6) % 7; // still last night's shift
}
