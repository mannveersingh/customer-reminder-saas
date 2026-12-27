// Money is integer paise everywhere. Rupees only appear in what people type and read,
// and these functions convert using whole numbers only (no floating point).

// "250", "250.5", "₹1,250.50" -> 25000, 25050, 125050. Null if it is not an amount.
// Up to ₹99,99,999.99, which fits the database's integer columns.
export function parseRupees(input: string): number | null {
  const s = input.trim().replace(/^₹\s*/, "").replace(/,/g, "");
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

const indianGroups = new Intl.NumberFormat("en-IN");

function split(paise: number) {
  const abs = Math.abs(paise);
  const rest = abs % 100;
  return { rupees: (abs - rest) / 100, decimals: rest ? `.${String(rest).padStart(2, "0")}` : "" };
}

// UPI links want rupees with two decimals: 199900 -> "1999.00"
export function upiAmount(paise: number): string {
  const { rupees, decimals } = split(paise);
  return `${rupees}${decimals || ".00"}`;
}

// For filling an amount box: 26050 -> "260.50", 37800 -> "378"
export function paiseToInput(paise: number): string {
  const { rupees, decimals } = split(paise);
  return `${rupees}${decimals}`;
}

// 12345650 -> "₹1,23,456.50", 37800 -> "₹378"
export function formatPaise(paise: number): string {
  const { rupees, decimals } = split(paise);
  return `${paise < 0 ? "-" : ""}₹${indianGroups.format(rupees)}${decimals}`;
}
