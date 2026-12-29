import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, buttonClass, Card, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { effectivePlan, hasService, hasShop, useCurrentBusiness } from "../../lib/business";
import { downloadFile } from "../../lib/csv";
import { formatDay, todayIST } from "../../lib/dates";
import { formatPaise } from "../../lib/money";
import { lastMonths, monthName, monthReport, percent, reportCsv, shopVisits } from "../../lib/reports";
import { SECTIONS } from "../../lib/sections";
import { useLoad } from "../../lib/useLoad";

// Simple numbers for one month, and who looked at the shop's page. The bars are plain boxes: no
// chart library for phones to download.
export default function Reports() {
  const { business, isOwner } = useCurrentBusiness();
  const today = todayIST();
  const months = lastMonths(today);
  const [month, setMonth] = useState(months[0]);
  const report = useLoad(`report:${business.id}:${month}`, () => monthReport(business.id, month));
  const r = report.data;
  const shop = hasShop(business.type);
  const canExport = effectivePlan(business) !== "free";

  return (
    <>
      <Heading title="Reports" hint={SECTIONS.reports.hint} />
      <Visits />

      <label className="mb-4 block">
        <span className="mb-1 block text-lg font-bold">Mahina</span>
        <select value={month} onChange={(e) => setMonth(e.target.value)} className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-lg outline-none focus:border-accent focus:ring-4 focus:ring-accent/20">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthName(m)}
            </option>
          ))}
        </select>
      </label>
      {!r && report.loading && <Loading />}
      {report.error && <PageError message={report.error} onRetry={report.reload} />}
      {r && (
        <>
          <div className={`mb-6 grid grid-cols-2 gap-3 ${report.loading ? "opacity-50" : ""}`}>
            <Number label="Mahine ki bikri" value={formatPaise(r.orders_paise + r.jobs_paise)} />
            <Number label="Payment mila" value={formatPaise(r.received_paise)} />
            {shop && <Number label="Orders" value={String(r.orders)} />}
            {hasService(business.type) && <Number label="Jobs poore" value={String(r.jobs)} />}
            {shop && <Number label="Dobara aane wale customer" value={`${percent(r.repeat_buyers, r.buyers)}%`} note={`${r.buyers} mein se ${r.repeat_buyers}`} />}
            {shop && (
              <Number
                label="Reminder se wapas aaye orders"
                value={String(r.came_back)}
                note={r.came_back > 0 ? formatPaise(r.came_back_paise) : `${r.reminders_sent} reminder bheje`}
              />
            )}
          </div>
          {shop && <p className="mb-6 text-sm text-gray-600">Reminder bhejne ke 7 din ke andar aaya order “reminder se wapas aaya” gina jata hai.</p>}

          {shop && (
            <Card title="Sabse zyada bikne wale">
              {r.products.length === 0 ? (
                <EmptyState title="Is mahine koi order nahi." />
              ) : (
                <ol className="space-y-3">
                  {r.products.slice(0, 10).map((p, i) => (
                    <li key={i}>
                      <Bar label={p.name} value={`${p.qty} bike · ${formatPaise(p.paise)}`} share={p.paise / r.products[0].paise} />
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          )}

          <Card title="Pichle 6 mahine ki bikri">
            <ol className="space-y-3">
              {r.months.map((m) => (
                <li key={m.month}>
                  <Bar label={monthName(m.month)} value={formatPaise(m.paise)} share={m.paise / Math.max(1, ...r.months.map((x) => x.paise))} />
                </li>
              ))}
            </ol>
          </Card>

          {canExport ? (
            <Button variant="secondary" onClick={() => downloadFile(`report-${month.slice(0, 7)}.csv`, reportCsv(month, r))}>
              CSV download karo (Excel)
            </Button>
          ) : (
            <p className="rounded-xl bg-gray-50 p-4 text-base text-gray-700">
              Report ka CSV (Excel) download Lite plan se milta hai.{" "}
              {isOwner && (
                <Link to="/dashboard/plans" className="font-semibold text-accent underline">
                  Plans dekho
                </Link>
              )}
            </p>
          )}
        </>
      )}
    </>
  );
}

function Visits() {
  const { business } = useCurrentBusiness();
  const today = todayIST();
  const visits = useLoad(`visits:${business.id}:${today}`, () => shopVisits(business.id));
  const v = visits.data;
  if (visits.error) return <PageError message={visits.error} onRetry={visits.reload} />;
  if (!v) return null;
  const most = Math.max(1, ...v.days.map((d) => d.visitors));
  return (
    <Card title="Aapka page kitne logo ne dekha">
      <div className="mb-4 grid grid-cols-2 gap-3">
        <Number label="Aaj" value={String(v.today)} note={`${v.today_repeats} pehle bhi aaye the`} />
        <Number label="7 din mein" value={String(v.visitors)} note={`${v.repeats} dobara aaye`} />
      </div>
      <ol className="mb-4 flex h-32 items-end gap-1.5" aria-label="Pichle 7 din">
        {v.days.map((d) => (
          <li key={d.day} className="flex h-full flex-1 flex-col items-center justify-end text-center">
            <span className="text-sm font-semibold">{d.visitors}</span>
            <span aria-hidden="true" className="w-full rounded-t bg-accent" style={{ height: `${Math.round((d.visitors / most) * 70)}%`, minHeight: 2 }} />
            <span className="mt-1 text-xs text-gray-600">{formatDay(d.day, today)}</span>
          </li>
        ))}
      </ol>
      {v.products.length > 0 && (
        <>
          <h3 className="mb-2 text-base font-bold">Sabse zyada dekhe gaye product (7 din)</h3>
          <ol className="space-y-3">
            {v.products.map((p) => (
              <li key={p.id}>
                <Bar label={p.name} value={`${p.viewers} logo ne dekha`} share={p.viewers / v.products[0].viewers} />
              </li>
            ))}
          </ol>
        </>
      )}
      {v.visitors === 0 && (
        <Link to="/dashboard/settings/share" className={buttonClass("secondary")}>
          Link bhejo, log aayenge
        </Link>
      )}
      <p className="mt-3 text-sm text-gray-600">Sirf ginti hai: kaun aaya, ye nahi dikhta. Aapki apni visit nahi gini jati.</p>
    </Card>
  );
}

function Number({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 p-4">
      <p className="text-base text-gray-700">{label}</p>
      <p className="mt-1 text-2xl font-extrabold break-words">{value}</p>
      {note && <p className="text-sm text-gray-600">{note}</p>}
    </div>
  );
}

function Bar({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <>
      <p className="flex flex-wrap justify-between gap-x-3 text-base">
        <span className="min-w-0 font-medium break-words">{label}</span>
        <span className="text-gray-700">{value}</span>
      </p>
      <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-gray-100">
        <div className="h-2 rounded-full bg-accent" style={{ width: `${share > 0 ? Math.max(1, Math.round(share * 100)) : 0}%` }} />
      </div>
    </>
  );
}
