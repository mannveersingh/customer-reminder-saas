import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import PaymentReview from "../../components/PaymentReview";
import { ReminderButton } from "../../components/ReminderButton";
import { useToast } from "../../components/Toast";
import { Alert, Badge, Button, buttonClass, Card, Heading, Loading, PageError, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { formatTime, todayIST } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { formatPaise, paiseToInput } from "../../lib/money";
import { emailCustomer, getOrder, ORDER_STATUSES, orderCode, paymentBadge, type Order, type OrderStatus } from "../../lib/orders";
import { orderNote } from "../../lib/reminders";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { amountSchema, formatPhone } from "../../lib/validation";
import { StatusBadge } from "./Orders";

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "other", label: "Other" },
] as const;

export default function OrderDetail() {
  const confirm = useConfirm();
  const toast = useToast();
  const { id = "" } = useParams();
  const { business, isOwner, manages } = useCurrentBusiness();
  const page = useLoad(`order:${business.id}:${id}`, () => getOrder(business.id, id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (page.loading && !page.data) return <Loading />;
  if (page.error) return <PageError message={page.error} onRetry={page.reload} />;
  if (!page.data) {
    return (
      <>
        <Heading title="Order nahi mila" hint="Ye order nahi mila." />
        <Link to="/dashboard/orders" className="font-medium text-accent underline">
          Orders par jao
        </Link>
      </>
    );
  }

  const { order, paid, optedOut } = page.data;
  const code = orderCode(order.id);
  const due = Math.max(0, order.total_paise - paid);

  async function setStatus(status: OrderStatus) {
    if (status === order.status) return;
    if (status === "cancelled") {
      const ok = await confirm({ title: `Cancel order #${code}?`, confirmLabel: "Haan, cancel karo", danger: true });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    const { error } = await supabase.from("orders").update({ status }).eq("business_id", business.id).eq("id", order.id);
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    page.setData({ ...page.data!, order: { ...order, status } });
    void emailCustomer(order.id, "status");
    toast(`Order #${code}: ${ORDER_STATUSES.find((s) => s.id === status)?.label}.`);
  }

  // One message that fits now: received, please pay, or thank you. A payment reminder is a
  // reminder, so not for customers who said STOP.
  const today = todayIST();
  const settled = order.payment_status === "paid" || order.payment_claim === "verified";
  const waiting = order.payment_claim === "payment_claimed";
  const messages =
    order.status === "cancelled"
      ? []
      : [
          ...(order.status !== "delivered" ? [{ label: "Order confirm ka message", text: orderNote("order", order, order.total_paise, business, today) }] : []),
          ...(settled && manages ? [{ label: "Payment ke liye thank you", text: orderNote("paid", order, paid || order.total_paise, business, today) }] : []),
          ...(manages && !settled && !waiting && !optedOut && due > 0 ? [{ label: "Payment ka reminder", text: orderNote("payment", order, due, business, today) }] : []),
        ];

  return (
    <>
      <Link to="/dashboard/orders" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Orders
      </Link>
      <h1 className="text-2xl font-bold">Order #{code}</h1>
      <p className="mb-2 text-base text-gray-600">{formatTime(order.created_at)}</p>
      <div className="mb-5 flex flex-wrap gap-2">
        <StatusBadge status={order.status} />
        <Badge tone={paymentBadge(order).tone}>{paymentBadge(order).text}</Badge>
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      <Card title="Customer">
        <p className="text-lg font-semibold">
          {order.customer_id && manages ? (
            <Link to={`/dashboard/customers/${order.customer_id}`} className="underline">
              {order.customer_name}
            </Link>
          ) : (
            order.customer_name
          )}
        </p>
        <p className="text-base text-gray-700">{formatPhone(order.customer_phone)}</p>
        {order.customer_email && <p className="text-base break-all text-gray-700">{order.customer_email}</p>}
        {order.customer_address && <p className="mt-1 text-base whitespace-pre-line text-gray-700">{order.customer_address}</p>}
        {!order.customer_id && <p className="mt-1 text-sm text-gray-600">Aapki customer list mein nahi hai.</p>}
        <a href={`tel:+91${order.customer_phone}`} className={buttonClass("secondary", "mt-3")}>
          Call karo
        </a>
      </Card>

      {messages.length > 0 && (
        <Card title="WhatsApp par message bhejo">
          <div className="space-y-2">
            {messages.map((m, i) => (
              <ReminderButton key={m.label} phone={order.customer_phone} message={m.text} label={m.label} variant={i === 0 ? "primary" : "secondary"} />
            ))}
          </div>
          {isOwner && (
            <Link to="/dashboard/settings/messages" className="inline-block py-2 text-base font-medium text-accent underline">
              Message badlo
            </Link>
          )}
        </Card>
      )}

      <Card title="Items">
        <Items order={order} />
      </Card>

      <Card title="Status">
        <div className="grid grid-cols-2 gap-2">
          {/* The staff role can't cancel (guard_order_update in 0010_staff_links.sql). */}
          {ORDER_STATUSES.filter((s) => manages || s.id !== "cancelled").map((s) => (
            <Button
              key={s.id}
              size="sm"
              variant={order.status === s.id ? "primary" : "secondary"}
              aria-pressed={order.status === s.id}
              disabled={busy || (!manages && order.status === "cancelled")}
              onClick={() => setStatus(s.id)}
            >
              {s.label}
            </Button>
          ))}
        </div>
      </Card>

      {/* Payments are for the owner and managers only; the staff role can't read them. */}
      {manages && <PaymentCard
        order={order}
        paid={paid}
        due={due}
        onSaved={() => page.reload()}
        onLocalStatus={(payment_status) => page.setData({ ...page.data!, order: { ...order, payment_status } })}
      />}

      {manages && (
        <Link to={`/bill/${order.id}`} className={buttonClass("secondary")}>
          Print bill
        </Link>
      )}
    </>
  );
}

export function Items({ order }: { order: Order }) {
  return (
    <>
      <ul className="divide-y divide-gray-200">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className="block font-medium break-words">{item.name}</span>
              <span className="block text-sm text-gray-600">
                {item.qty} × {formatPaise(item.price_paise)}
                {item.unit ? ` / ${item.unit}` : ""}
              </span>
            </span>
            <span className="shrink-0 font-semibold">{formatPaise(item.line_paise)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold">
        <span>Total</span>
        <span>{formatPaise(order.total_paise)}</span>
      </p>
    </>
  );
}

type PaymentProps = {
  order: Order;
  paid: number;
  due: number;
  onSaved: () => void;
  onLocalStatus: (status: Order["payment_status"]) => void;
};

// A payment against this order is saved in payments (so udhaar stays right). The
// database then sets the order's payment status from the total paid.
function PaymentCard({ order, paid, due, onSaved, onLocalStatus }: PaymentProps) {
  const { business } = useCurrentBusiness();
  const toast = useToast();
  const [method, setMethod] = useState<"cash" | "upi" | "other" | "">("");
  const [amount, setAmount] = useState("");
  const [part, setPart] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function record(amountPaise: number) {
    if (!method) return setError("Choose how they paid.");
    setBusy(true);
    setError("");
    const { error } = await supabase.from("payments").insert({
      business_id: business.id,
      customer_id: order.customer_id,
      order_id: order.id,
      amount_paise: amountPaise,
      method,
      paid_on: todayIST(),
      note: `Order #${orderCode(order.id)}`,
    });
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    setAmount("");
    setPart(false);
    toast(`${formatPaise(amountPaise)} payment saved.`);
    onSaved();
  }

  function onPart(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = amountSchema.safeParse(amount);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (parsed.data > due) return setError(`That is more than the ${formatPaise(due)} still due.`);
    void record(parsed.data);
  }

  // Without a saved customer there is no payment record, only the order's status.
  async function setStatusOnly(payment_status: Order["payment_status"]) {
    setBusy(true);
    const { error } = await supabase.from("orders").update({ payment_status }).eq("business_id", business.id).eq("id", order.id);
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    onLocalStatus(payment_status);
  }

  return (
    <Card title="Payment">
      <p className="mb-3 text-base">
        Paid <strong>{formatPaise(paid)}</strong> of {formatPaise(order.total_paise)}
        {due > 0 ? (
          <>
            {" "}· <span className="font-semibold text-red-700">{formatPaise(due)} due</span>
          </>
        ) : null}
      </p>
      {error && <Alert tone="error">{error}</Alert>}

      {order.payment_claim === "payment_claimed" && (
        <div className="mb-4">
          <PaymentReview order={order} onDone={onSaved} />
        </div>
      )}
      {order.gateway_payment_id && (
        <Alert tone="success">
          Online payment mil gaya, apne aap verified. Razorpay number: <strong className="break-all select-all">{order.gateway_payment_id}</strong>
        </Alert>
      )}
      {!order.gateway_payment_id && order.payment_claim !== "payment_claimed" && order.payment_utr && (
        <p className="mb-3 text-sm break-all text-gray-700">
          UTR {order.payment_utr}: {order.payment_claim === "verified" ? "verified" : "rejected. Customer naya UTR bhej sakta hai; unhe WhatsApp par bata do."}
        </p>
      )}

      {!order.customer_id ? (
        <>
          <p className="mb-3 text-sm text-gray-600">
            Ye customer aapki list mein nahi hai, isliye payment udhaar mein nahi judega. Order par nishaan laga sakte ho.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" onClick={() => setStatusOnly("paid")} disabled={busy || order.payment_status === "paid"}>
              Mark paid
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setStatusOnly("pending")} disabled={busy || order.payment_status === "pending"}>
              Mark not paid
            </Button>
          </div>
        </>
      ) : due === 0 ? (
        <Alert tone="success">Poora payment mil gaya.</Alert>
      ) : (
        <>
          <p className="mb-1 text-base font-medium">Paid by</p>
          <div className="mb-3 grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <Button key={m.value} size="sm" variant={method === m.value ? "primary" : "secondary"} aria-pressed={method === m.value} onClick={() => setMethod(m.value)}>
                {m.label}
              </Button>
            ))}
          </div>
          {part ? (
            <form onSubmit={onPart} noValidate>
              <TextField label="Amount received" prefix="₹" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={paiseToInput(due)} />
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="secondary" onClick={() => setPart(false)}>
                  Cancel
                </Button>
                <Button size="sm" type="submit" disabled={busy}>
                  Save
                </Button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" onClick={() => record(due)} disabled={busy}>
                Mark fully paid
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setPart(true)} disabled={busy}>
                Part payment
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
