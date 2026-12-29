import { useState } from "react";
import { Link } from "react-router-dom";
import { listCustomers, type Customer } from "../lib/customers";
import { useDebounced, useLoad } from "../lib/useLoad";
import { formatPhone } from "../lib/validation";
import { TextField } from "./ui";

type Props = {
  businessId: string;
  value: Pick<Customer, "id" | "name" | "phone"> | null;
  onChange: (customer: Customer | null) => void;
  error?: string;
};

// Search by name or phone, then tap a customer.
export function CustomerPicker({ businessId, value, onChange, error }: Props) {
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim());
  const results = useLoad(`pick:${businessId}:${search}`, () => listCustomers(businessId, search, 6));

  if (value) {
    return (
      <div className="mb-5">
        <p className="mb-1 text-base font-medium">Customer</p>
        <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-accent bg-accent-soft p-3">
          <span className="min-w-0">
            <span className="block truncate text-lg font-semibold">{value.name}</span>
            <span className="text-base text-gray-700">{formatPhone(value.phone)}</span>
          </span>
          <button type="button" onClick={() => onChange(null)} className="h-11 shrink-0 rounded-xl px-3 font-semibold text-accent">
            Change
          </button>
        </div>
      </div>
    );
  }

  const rows = results.data?.rows ?? [];
  return (
    <div className="mb-5">
      <TextField
        label="Customer"
        type="search"
        placeholder="Naam ya phone se dhoondho"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        error={error}
        autoComplete="off"
      />
      <div className="-mt-3">
        {results.error && <p className="text-base text-red-700">{results.error}</p>}
        {!results.data && results.loading && <p className="text-base text-gray-600">Loading…</p>}
        {rows.length > 0 && (
          <ul className="divide-y divide-gray-200 overflow-hidden rounded-xl border border-gray-200">
            {rows.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onChange(c)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left hover:bg-gray-50">
                  <span className="truncate text-lg font-medium">{c.name}</span>
                  <span className="shrink-0 text-base text-gray-600">{formatPhone(c.phone)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {results.data && rows.length === 0 && (
          <p className="text-base text-gray-700">
            {search ? "No customer found." : "Abhi koi customer nahi hai."}{" "}
            <Link to="/dashboard/customers/new" className="font-medium text-accent underline">
              Customer jodo
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
