import { Link, useParams } from "react-router-dom";
import { LoadError } from "../components/Session";
import { Button, Loading, PageError } from "../components/ui";
import { useBusiness } from "../lib/business";
import { formatTime } from "../lib/dates";
import { formatPaise } from "../lib/money";
import { getOrder, orderCode, PAYMENT_LABELS } from "../lib/orders";
import { useLoad } from "../lib/useLoad";
import { formatPhone } from "../lib/validation";

// /bill/:id: a plain page that prints well on A4 or a small receipt printer.
export default function Bill() {
  const { id = "" } = useParams();
  const { status, business, problem, reload } = useBusiness();
  const page = useLoad(`bill:${business?.id}:${id}`, () => (business ? getOrder(business.id, id) : Promise.resolve(null)));

  if (status === "loading" || (page.loading && !page.data)) return <Loading />;
  if (status === "error" || !business) return <LoadError error={problem} onRetry={reload} />;
  if (page.error) return <PageError message={page.error} onRetry={page.reload} />;
  if (!page.data) return <p className="p-6 text-lg">Ye order nahi mila.</p>;

  const { order, paid } = page.data;
  return (
    <main className="mx-auto max-w-md p-4 text-gray-900 print:max-w-none print:p-0">
      <div className="mb-6 flex gap-3 print:hidden">
        <Button onClick={() => window.print()}>Print</Button>
        <Link to={`/dashboard/orders/${order.id}`} className="flex min-h-12 items-center px-4 text-lg font-semibold text-accent">
          Back
        </Link>
      </div>

      <header className="mb-4 border-b border-gray-400 pb-3 text-center">
        <h1 className="text-xl font-bold">{business.name}</h1>
        {business.city && <p>{business.city}</p>}
        {business.whatsapp_number && <p>Phone: {formatPhone(business.whatsapp_number)}</p>}
      </header>

      <div className="mb-3 flex justify-between gap-3 text-sm">
        <p>
          Bill / Order #{orderCode(order.id)}
          <br />
          {formatTime(order.created_at)}
        </p>
        <p className="text-right">
          {order.customer_name}
          <br />
          {formatPhone(order.customer_phone)}
        </p>
      </div>
      {order.customer_address && <p className="mb-3 text-sm whitespace-pre-line">{order.customer_address}</p>}

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-y border-gray-400 text-left">
            <th className="py-1">Item</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">Rate</th>
            <th className="py-1 text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item, i) => (
            <tr key={i} className="border-b border-gray-200 align-top">
              <td className="py-1 pr-2">
                {item.name}
                {item.unit ? ` (${item.unit})` : ""}
              </td>
              <td className="py-1 text-right">{item.qty}</td>
              <td className="py-1 text-right">{formatPaise(item.price_paise)}</td>
              <td className="py-1 text-right">{formatPaise(item.line_paise)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-gray-900 text-base font-bold">
            <td className="py-2" colSpan={3}>
              Total
            </td>
            <td className="py-2 text-right">{formatPaise(order.total_paise)}</td>
          </tr>
        </tfoot>
      </table>

      <p className="mt-3 text-sm">
        Payment: {PAYMENT_LABELS[order.payment_status]}
        {paid > 0 && order.payment_status !== "paid" ? ` (${formatPaise(paid)} received)` : ""}
      </p>
      <p className="mt-6 text-center text-sm">Dhanyavaad! Thank you.</p>
    </main>
  );
}
