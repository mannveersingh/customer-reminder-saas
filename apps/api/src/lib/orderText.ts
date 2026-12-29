// Money is integer paise; these helpers only turn it into text.

const indianGroups = new Intl.NumberFormat("en-IN");

function split(paise: number) {
  const rest = paise % 100;
  return { rupees: (paise - rest) / 100, rest };
}

// 56400 -> "₹564", 37850 -> "₹378.50"
export function formatPaise(paise: number) {
  const { rupees, rest } = split(paise);
  return `₹${indianGroups.format(rupees)}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}

// UPI amounts are rupees with two decimals: 56400 -> "564.00"
export function upiAmount(paise: number) {
  const { rupees, rest } = split(paise);
  return `${rupees}.${String(rest).padStart(2, "0")}`;
}

export type OrderLine = { name: string; unit: string | null; qty: number; price_paise: number; line_paise: number };

export type PlacedOrder = {
  order_id: string;
  code: string;
  total_paise: number;
  items: OrderLine[];
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string | null;
  business_name: string;
  business_whatsapp: string | null;
  business_upi: string | null;
};

// upi://pay?pa=<upi>&pn=<business>&am=<amount>&cu=INR, plus a note with the order code.
// The UPI ID is left as is (database rules allow only letters, digits, . _ - and one @);
// some UPI apps fail on an encoded "@".
export function upiLink(o: PlacedOrder) {
  if (!o.business_upi) return null;
  const name = encodeURIComponent(o.business_name);
  const note = encodeURIComponent(`Order ${o.code}`);
  return `upi://pay?pa=${o.business_upi}&pn=${name}&am=${upiAmount(o.total_paise)}&cu=INR&tn=${note}`;
}

export function formatPhone(phone: string) {
  return `${phone.slice(0, 5)} ${phone.slice(5)}`;
}

// The order as a WhatsApp message to the shop. The customer taps send.
export function orderMessage(o: PlacedOrder) {
  const lines = o.items.map(
    (item, i) => `${i + 1}. ${item.name}${item.unit ? ` (${item.unit})` : ""} x ${item.qty} = ${formatPaise(item.line_paise)}`,
  );
  return [
    `Naya order #${o.code}`,
    `Naam: ${o.customer_name}`,
    `Phone: ${formatPhone(o.customer_phone)}`,
    ...(o.customer_address ? [`Address: ${o.customer_address}`] : []),
    "",
    ...lines,
    "",
    `Total: ${formatPaise(o.total_paise)}`,
  ].join("\n");
}

export function whatsappLink(o: PlacedOrder) {
  if (!o.business_whatsapp) return null;
  return `https://wa.me/91${o.business_whatsapp}?text=${encodeURIComponent(orderMessage(o))}`;
}
