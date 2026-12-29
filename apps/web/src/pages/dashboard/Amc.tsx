import { Link } from "react-router-dom";
import { ReminderButton } from "../../components/ReminderButton";
import { Badge, buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { AMC_WINDOW_DAYS, amcEnding, assetLabel } from "../../lib/assets";
import { useCurrentBusiness } from "../../lib/business";
import { daysBetween, formatDay, formatTime, todayIST } from "../../lib/dates";
import { openDues, updateDue, type DueItem } from "../../lib/dues";
import { reminderMessage } from "../../lib/reminders";
import { useLoad } from "../../lib/useLoad";

// Machines whose AMC ends in the next 60 days, with a WhatsApp renewal reminder.
export default function Amc() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const page = useLoad(`amc:${business.id}:${today}`, async () => {
    const all = await amcEnding(business.id, today);
    // Customers who said STOP are not in a list for sending reminders.
    const assets = all.filter((a) => !a.customer.opt_out_reminders);
    // The machine's open AMC reminder, so "Message bheja?" can mark it sent.
    const dues = assets.length > 0 ? await openDues(business.id, { kind: "amc" }) : [];
    return { assets, dues, optedOut: all.length - assets.length };
  });

  const dueFor = (assetId: string) => page.data?.dues.find((d) => d.asset?.id === assetId);

  async function markSent(due: DueItem) {
    const { due: saved } = await updateDue(business.id, due.id, { status: "sent" });
    if (saved && page.data) page.setData({ ...page.data, dues: page.data.dues.map((d) => (d.id === saved.id ? saved : d)) });
  }

  return (
    <>
      <Link to="/dashboard/jobs" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Jobs
      </Link>
      <Heading title="AMC renewals" hint={`Agle ${AMC_WINDOW_DAYS} din mein khatam hone wale AMC.`} />
      {!page.data && page.loading && <Loading />}
      {page.error && <PageError message={page.error} onRetry={page.reload} />}
      {page.data?.assets.length === 0 && (
        <EmptyState
          title={`Agle ${AMC_WINDOW_DAYS} din mein koi AMC khatam nahi ho raha.`}
          hint="Machine mein AMC ki end date daalo, reminder apne aap banega."
        />
      )}

      {page.data && page.data.assets.length > 0 && (
        <ul className="space-y-3">
          {page.data.assets.map((asset) => {
            const ends = asset.amc_expires_on!;
            const left = daysBetween(today, ends);
            const due = dueFor(asset.id);
            const label = assetLabel(asset);
            const message = reminderMessage({
              kind: "amc",
              title: label,
              dueDate: ends,
              amcEndsOn: ends,
              amountPaise: null,
              customerName: asset.customer.name,
              lastOn: asset.last_service_on,
              shop: business,
              today,
            });
            return (
              <li key={asset.id} className="rounded-2xl border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/dashboard/customers/${asset.customer.id}`} className="block text-lg font-semibold break-words underline-offset-2 hover:underline">
                      {asset.customer.name}
                    </Link>
                    <p className="text-base">
                      {label}
                      {asset.model ? ` · ${asset.model}` : ""}
                    </p>
                  </div>
                  <p className={`shrink-0 text-right text-base font-semibold ${left <= 15 ? "text-red-700" : "text-gray-700"}`}>
                    {left === 0 ? "Ends today" : `${left} days left`}
                  </p>
                </div>
                <p className="mt-1 text-sm text-gray-600">AMC ends {formatDay(ends, today)}</p>
                {due?.status === "sent" && due.sent_at && (
                  <div className="mt-2">
                    <Badge tone="green">Sent {formatTime(due.sent_at)}</Badge>
                  </div>
                )}
                <div className="mt-3 space-y-2">
                  <ReminderButton
                    phone={asset.customer.phone}
                    message={message}
                    label="WhatsApp par renewal ka message"
                    onSent={due ? () => markSent(due) : undefined}
                  />
                  <Link to={`/dashboard/machines/${asset.id}`} className={buttonClass("secondary", "", "sm")}>
                    Renew ho gaya? Nayi date daalo
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page.data && page.data.optedOut > 0 && (
        <p className="mt-4 text-base text-gray-600">{page.data.optedOut} aur AMC un customers ke hain jinhone reminder band karwaya hai (STOP).</p>
      )}
    </>
  );
}
