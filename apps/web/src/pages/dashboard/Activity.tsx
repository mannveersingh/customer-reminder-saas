import { useState } from "react";
import { Button, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { activityText } from "../../lib/activity";
import { APP_NAME } from "../../config";
import { useCurrentBusiness } from "../../lib/business";
import { formatTime } from "../../lib/dates";
import { loadActivity, type LogEntry } from "../../lib/staff";
import { useLoad } from "../../lib/useLoad";
import { BackToSettings } from "./Settings";

const PAGE = 50; // business_activity() in 0010_staff_links.sql

// Who did what in the shop. Only the owner sees it, and nobody can change it.
export default function Activity() {
  const { business } = useCurrentBusiness();
  const first = useLoad(`activity:${business.id}`, () => loadActivity(business.id, null));
  const [older, setOlder] = useState<LogEntry[]>([]);
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const rows = [...(first.data ?? []), ...older];

  async function more() {
    setBusy(true);
    setFailed(false);
    try {
      const next = await loadActivity(business.id, rows[rows.length - 1].at);
      setOlder((o) => [...o, ...next]);
      setEnd(next.length < PAGE);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <>
      <BackToSettings />
      <Heading title="Kisne kya kiya" hint="Rate, stock, order aur payment ke badlav. Roz ka kaam tabhi likha jata hai jab dukaan mein staff ho." />
      {!first.data && first.loading && <Loading />}
      {!first.data && first.error && <PageError message={first.error} onRetry={first.reload} />}
      {first.data?.length === 0 && <EmptyState title="Abhi kuch nahi hai." hint="Jab staff kuch badlega, yahan dikhega." />}
      {rows.length > 0 && (
        <ol className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
          {rows.map((r) => (
            <li key={r.id} className="px-4 py-3">
              <p className="text-base font-medium break-words">{activityText(r)}</p>
              <p className="text-sm break-all text-gray-600">
                {r.who === "owner" ? "Aap (owner)" : (r.who ?? `${APP_NAME} team`)} · {formatTime(r.at)}
              </p>
            </li>
          ))}
        </ol>
      )}
      {failed && <p className="mt-3 text-base text-red-700">Nahi khula. Internet check karo aur phir try karo.</p>}
      {rows.length >= PAGE && !end && (
        <Button variant="secondary" className="mt-4" onClick={more} disabled={busy}>
          Aur purana dekho
        </Button>
      )}
    </>
  );
}
