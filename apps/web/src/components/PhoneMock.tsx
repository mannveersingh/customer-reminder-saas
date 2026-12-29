import type { ReactNode } from "react";

// Phones drawn with CSS for the landing page: no image files. The drawing is hidden from screen
// readers; the element around it says in words what it shows.
export function Phone({ className = "mx-auto max-w-72", children }: { className?: string; children: ReactNode }) {
  return (
    <div aria-hidden="true" className={`w-full rounded-[2rem] border-[10px] border-gray-900 bg-white shadow-xl ${className}`}>
      <div className="overflow-hidden rounded-[1.4rem] pb-2">
        <div className="mx-auto mt-1 mb-2 h-1.5 w-16 rounded-full bg-gray-200" />
        {children}
      </div>
    </div>
  );
}

const ITEMS: [string, string, number][] = [
  ["Atta 5 kg", "₹250", 1],
  ["Milk 1 litre", "₹64", 2],
  ["Water jar 20 L", "₹40", 0],
];

export function ShopScreen() {
  return (
    <>
      <div className="border-b border-gray-200 px-3 pb-2">
        <p className="text-sm font-bold">Sharma Kirana</p>
        <p className="text-xs text-gray-500">Pune · Khula hai</p>
      </div>
      <ul className="divide-y divide-gray-100 text-sm">
        {ITEMS.map(([name, price, qty]) => (
          <li key={name} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <span>
              <span className="block font-medium">{name}</span>
              <span className="block text-xs text-gray-500">{price}</span>
            </span>
            {qty > 0 ? (
              <span className="flex items-center gap-2 rounded-full border border-accent px-2 py-0.5 text-xs font-bold text-accent">
                <span>−</span>
                {qty}
                <span>+</span>
              </span>
            ) : (
              <span className="flex size-7 items-center justify-center rounded-full bg-accent text-base font-bold text-white">+</span>
            )}
          </li>
        ))}
      </ul>
      <div className="mx-3 mt-2 rounded-xl bg-accent px-3 py-2.5 text-center text-sm font-semibold text-white">Order bhejo · ₹378</div>
    </>
  );
}

export function ServiceScreen() {
  return (
    <>
      <p className="px-3 pb-2 text-sm font-bold">Aaj ke kaam</p>
      <div className="space-y-2 px-3 text-sm">
        <div className="rounded-xl border border-gray-200 p-2.5">
          <div className="flex items-start justify-between gap-2">
            <span className="font-semibold">RO service</span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">Aaj</span>
          </div>
          <p className="text-xs text-gray-500">Priya Nair · 11:00 am</p>
          <div className="mt-2 rounded-lg bg-accent py-1.5 text-center text-xs font-semibold text-white">Job done</div>
        </div>
        <div className="rounded-xl border border-gray-200 p-2.5">
          <span className="font-semibold">AC ka AMC: 5 Jan ko khatam</span>
          <p className="text-xs text-gray-500">Vikas Patil · Voltas 1.5 ton</p>
          <div className="mt-2 rounded-lg bg-accent py-1.5 text-center text-xs font-semibold text-white">WhatsApp reminder</div>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-gray-200 p-2.5">
          <span>
            <span className="block font-semibold">Ramesh Kumar</span>
            <span className="block text-xs text-gray-500">Udhaar baaki</span>
          </span>
          <span className="font-bold text-red-700">₹1,250</span>
        </div>
      </div>
    </>
  );
}
