import { supabase } from "./supabase";
import { must } from "./useLoad";
import { importRowSchema } from "./validation";
import { parseCsv } from "./csv";

// Every query here filters by business_id. RLS already limits owners to their own
// rows; the filter keeps that true even for admins and makes the intent clear.

export type Customer = {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  notes: string | null;
  opt_out_reminders: boolean;
  created_at: string;
};

export const CUSTOMER_COLUMNS = "id, name, phone, address, notes, opt_out_reminders, created_at";

export type CustomerSummary = {
  orders_count: number;
  jobs_count: number;
  billed_paise: number;
  paid_paise: number;
  balance_paise: number; // udhaar; negative = advance
};

// Name search, or phone search when only digits (and + - spaces) are typed.
export async function listCustomers(businessId: string, search: string, limit: number) {
  let query = supabase
    .from("customers")
    .select(CUSTOMER_COLUMNS, { count: "exact" })
    .eq("business_id", businessId)
    .order("name")
    .limit(limit);

  const text = search.trim().replace(/\\/g, "");
  if (/^[\d\s+()-]+$/.test(text)) {
    const digits = text.replace(/^\+91/, "").replace(/\D/g, "");
    query = query.like("phone", `%${digits}%`);
  } else if (text) {
    query = query.ilike("name", `%${text}%`);
  }

  const result = await query;
  return { rows: must(result) as Customer[], total: result.count ?? 0 };
}

export async function getCustomer(businessId: string, id: string) {
  const result = await supabase
    .from("customers")
    .select(CUSTOMER_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", id)
    .maybeSingle();
  return must(result) as Customer | null;
}

export async function customerByPhone(businessId: string, phone: string) {
  const { data } = await supabase
    .from("customers")
    .select("id, name")
    .eq("business_id", businessId)
    .eq("phone", phone)
    .maybeSingle();
  return data as { id: string; name: string } | null;
}

export async function customerCount(businessId: string) {
  const result = await supabase
    .from("customers")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId);
  must(result);
  return result.count ?? 0;
}

// Which of these phone numbers are already saved. Asked in chunks to keep URLs short.
export async function existingPhones(businessId: string, phones: string[]) {
  const found = new Set<string>();
  for (let i = 0; i < phones.length; i += 150) {
    const result = await supabase
      .from("customers")
      .select("phone")
      .eq("business_id", businessId)
      .in("phone", phones.slice(i, i + 150));
    for (const row of must(result) as { phone: string }[]) found.add(row.phone);
  }
  return found;
}

// Every customer, 1000 at a time (Supabase returns at most 1000 rows per request).
export async function allCustomers(businessId: string) {
  const rows: Customer[] = [];
  for (let from = 0; ; from += 1000) {
    const result = await supabase
      .from("customers")
      .select(CUSTOMER_COLUMNS)
      .eq("business_id", businessId)
      .order("created_at")
      .order("id")
      .range(from, from + 999);
    const page = must(result) as Customer[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

export type ImportRow = { line: number; name: string; phone: string; address: string | null };
export type ImportProblem = { line: number; reason: string };

export const MAX_IMPORT_ROWS = 5000;

const HEADERS: Record<string, "name" | "phone" | "address"> = {
  name: "name",
  customername: "name",
  customer: "name",
  phone: "phone",
  phonenumber: "phone",
  mobile: "phone",
  mobilenumber: "phone",
  mobileno: "phone",
  number: "phone",
  whatsapp: "phone",
  whatsappnumber: "phone",
  contact: "phone",
  address: "address",
  area: "address",
};

// Reads a customers CSV (name, phone, address) and checks every row. Line numbers
// match the spreadsheet, so the owner can find and fix a row.
export function readCustomerCsv(text: string) {
  const table = parseCsv(text);
  const head = (table[0] ?? []).map((c) => HEADERS[c.toLowerCase().replace(/[^a-z]/g, "")]);
  const hasHeader = head.includes("name") && head.includes("phone");
  const column = (field: "name" | "phone" | "address", fallback: number) =>
    hasHeader ? head.indexOf(field) : fallback;
  const nameAt = column("name", 0);
  const phoneAt = column("phone", 1);
  const addressAt = column("address", 2);

  const rows: ImportRow[] = [];
  const problems: ImportProblem[] = [];
  const firstLineOf = new Map<string, number>();
  const data = table.slice(hasHeader ? 1 : 0);
  if (data.length > MAX_IMPORT_ROWS) {
    return { rows, problems, total: data.length, error: `This file has ${data.length} rows. The most at once is ${MAX_IMPORT_ROWS}.` };
  }

  data.forEach((cells, i) => {
    const line = i + (hasHeader ? 2 : 1);
    const parsed = importRowSchema.safeParse({
      name: cells[nameAt] ?? "",
      phone: cells[phoneAt] ?? "",
      address: addressAt >= 0 ? (cells[addressAt] ?? "") : "",
    });
    if (!parsed.success) {
      problems.push({ line, reason: parsed.error.issues[0].message });
      return;
    }
    const first = firstLineOf.get(parsed.data.phone);
    if (first) {
      problems.push({ line, reason: `Same phone number as line ${first}` });
      return;
    }
    firstLineOf.set(parsed.data.phone, line);
    rows.push({ line, ...parsed.data });
  });

  return { rows, problems, total: data.length, error: null };
}
