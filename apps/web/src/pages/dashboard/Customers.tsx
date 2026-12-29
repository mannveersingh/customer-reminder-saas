import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, buttonClass, EmptyState, Heading, Loading, PageError, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { allCustomers, listCustomers } from "../../lib/customers";
import { downloadFile, toCsv } from "../../lib/csv";
import { dayOf, todayIST } from "../../lib/dates";
import { SECTIONS } from "../../lib/sections";
import { useDebounced, useLoad } from "../../lib/useLoad";
import { formatPhone } from "../../lib/validation";

const PAGE = 50;

export default function Customers() {
  const { business } = useCurrentBusiness();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const search = useDebounced(query.trim());
  const list = useLoad(`customers:${business.id}:${search}:${limit}`, () => listCustomers(business.id, search, limit));
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function exportCsv() {
    setExporting(true);
    setExportError("");
    try {
      const rows = await allCustomers(business.id);
      const csv = toCsv([
        ["name", "phone", "address", "notes", "opted_out", "added_on"],
        ...rows.map((c) => [c.name, c.phone, c.address, c.notes, c.opt_out_reminders ? "yes" : "no", dayOf(c.created_at)]),
      ]);
      downloadFile(`customers-${todayIST()}.csv`, csv);
    } catch {
      setExportError("Export nahi hua. Internet check karo aur phir try karo.");
    }
    setExporting(false);
  }

  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;
  const noCustomersYet = list.data && total === 0 && search === "";

  return (
    <>
      <Heading title="Customers" hint={SECTIONS.customers.hint} />
      <Link to="/dashboard/customers/new" className={buttonClass()}>
        + Customer jodo
      </Link>
      <div className="mt-3 mb-6 grid grid-cols-2 gap-3">
        <Link to="/dashboard/customers/import" className={buttonClass("secondary", "", "sm")}>
          Import CSV
        </Link>
        <Button size="sm" variant="secondary" onClick={exportCsv} disabled={exporting || noCustomersYet === true}>
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      </div>
      {exportError && <Alert tone="error">{exportError}</Alert>}

      {!noCustomersYet && (
        <TextField
          label="Search"
          type="search"
          placeholder="Naam ya phone number"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
          autoComplete="off"
        />
      )}

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}

      {noCustomersYet && (
        <EmptyState title="Abhi koi customer nahi hai." hint="Pehla customer add karo, ya Excel/Google Sheets se CSV import karo." />
      )}

      {list.data && !noCustomersYet && rows.length === 0 && (
        <EmptyState title={`No customer found for "${search}".`} hint="Naam ya mobile number ka thoda hissa likh ke dekho." />
      )}

      {rows.length > 0 && (
        <>
          <p className="mb-2 text-sm text-gray-600" aria-live="polite">
            {total === 1 ? "1 customer" : `${total} customers`}
            {list.loading ? " · Updating…" : ""}
          </p>
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
            {rows.map((c) => (
              <li key={c.id}>
                <Link to={`/dashboard/customers/${c.id}`} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{c.name}</span>
                    <span className="block text-base text-gray-600">{formatPhone(c.phone)}</span>
                  </span>
                  {c.opt_out_reminders && <Badge>Opted out</Badge>}
                </Link>
              </li>
            ))}
          </ul>
          {total > rows.length && (
            <Button variant="secondary" className="mt-4" onClick={() => setLimit((n) => n + PAGE)} disabled={list.loading}>
              Show more ({total - rows.length} left)
            </Button>
          )}
        </>
      )}
    </>
  );
}
