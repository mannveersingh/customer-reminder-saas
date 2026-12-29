import { useState } from "react";
import { Link } from "react-router-dom";
import type { Business } from "../lib/business";
import { formatDay, formatTime } from "../lib/dates";
import { dbErrorMessage } from "../lib/errors";
import { formatPaise } from "../lib/money";
import { emailCustomer, orderCode } from "../lib/orders";
import { comeBackMessage, reminderMessage } from "../lib/reminders";
import { supabase } from "../lib/supabase";
import { noteReminder, type Task } from "../lib/tasks";
import { DueCard } from "./DueCard";
import PaymentReview from "./PaymentReview";
import { ReminderButton } from "./ReminderButton";
import { useToast } from "./Toast";
import { Alert, Button, EmptyState } from "./ui";

const FIRST = 8; // more than this at once only scares people

type Props = {
  tasks: Task[];
  business: Business;
  today: string;
  incomplete?: boolean; // some lists did not load: never say that everything is done
  onDone: (task: Task) => void;
};

// The first thing on the dashboard: what to do today, with one main button for each.
export function Tasks({ tasks, business, today, incomplete = false, onDone }: Props) {
  const [all, setAll] = useState(false);
  const shown = all ? tasks : tasks.slice(0, FIRST);
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-xl font-bold">Aaj ka kaam{tasks.length > 0 ? ` (${tasks.length})` : ""}</h2>
      {tasks.length === 0 && <EmptyState title={incomplete ? "Yahan abhi kuch nahi hai." : "Sab ho gaya! Aaj ka kaam poora."} hint={incomplete ? "Poori list abhi nahi khuli." : undefined} />}
      <ul className="space-y-3">
        {shown.map((task) => {
          const done = () => onDone(task);
          if (task.type === "due") return <DueCard key={task.key} due={task.due} business={business} today={today} onChange={done} />;
          return (
            <li key={task.key} className="rounded-2xl border border-gray-200 p-4">
              {task.type === "payment" && <PaymentTask task={task} onDone={done} />}
              {task.type === "order" && <OrderTask task={task} business={business} onDone={done} />}
              {(task.type === "udhaar" || task.type === "back") && <AskTask task={task} business={business} today={today} onDone={done} />}
            </li>
          );
        })}
      </ul>
      {tasks.length > shown.length && (
        <Button variant="secondary" className="mt-3" onClick={() => setAll(true)}>
          Aur {tasks.length - shown.length} kaam dekho
        </Button>
      )}
    </section>
  );
}

function OrderTitle({ label, task }: { label: string; task: Extract<Task, { type: "payment" | "order" }> }) {
  const o = task.order;
  return (
    <Link to={`/dashboard/orders/${o.id}`} className="mb-3 flex min-h-12 items-start justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-base font-semibold text-accent-dark">{label}</span>
        <span className="block text-lg font-semibold break-words">{o.customer_name}</span>
        <span className="block text-sm text-gray-600">
          #{orderCode(o.id)} · {formatTime(o.created_at)} · {o.items.length} item
        </span>
      </span>
      <span className="shrink-0 text-lg font-bold">{formatPaise(o.total_paise)}</span>
    </Link>
  );
}

function PaymentTask({ task, onDone }: { task: Extract<Task, { type: "payment" }>; onDone: () => void }) {
  return (
    <>
      <OrderTitle label="Payment verify baki hai" task={task} />
      <PaymentReview order={task.order} onDone={onDone} />
    </>
  );
}

function OrderTask({ task, business, onDone }: { task: Extract<Task, { type: "order" }>; business: Business; onDone: () => void }) {
  const { order } = task;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function confirmOrder() {
    setBusy(true);
    setError("");
    // Only while it is still new: someone else in the shop may have handled it already.
    const { error } = await supabase.from("orders").update({ status: "confirmed" }).eq("business_id", business.id).eq("id", order.id).eq("status", "new");
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    void emailCustomer(order.id, "status");
    toast(`Order #${orderCode(order.id)} confirm ho gaya.`);
    onDone();
  }

  return (
    <>
      <OrderTitle label="Naya order" task={task} />
      {error && <Alert tone="error">{error}</Alert>}
      <Button onClick={confirmOrder} disabled={busy}>
        {busy ? "Save ho raha hai…" : "Confirm karo"}
      </Button>
    </>
  );
}

// Old udhaar, or a customer who has not come for 30 days or more: a polite message.
function AskTask({ task, business, today, onDone }: { task: Extract<Task, { type: "udhaar" | "back" }>; business: Business; today: string; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const udhaar = task.type === "udhaar";
  const message = udhaar
    ? reminderMessage({ kind: "payment", title: "Udhaar", dueDate: today, amountPaise: task.row.balance_paise, customerName: task.row.name, shop: business, today })
    : comeBackMessage(task.row.name, task.row.last_on, business, today);

  async function note(sent: boolean) {
    setBusy(true);
    setError("");
    const failed = await noteReminder(business.id, today, task, sent);
    setBusy(false);
    if (failed) return setError(dbErrorMessage(failed));
    toast(sent ? "Ho gaya." : `${udhaar ? 7 : 30} din baad phir yaad dilayenge.`);
    onDone();
  }

  return (
    <>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold text-accent-dark">{udhaar ? "Purana udhaar baaki" : "Kaafi din se nahi aaye"}</p>
          <Link to={`/dashboard/customers/${task.row.customer_id}`} className="block text-lg font-semibold break-words underline-offset-2 hover:underline">
            {task.row.name}
          </Link>
          <p className="text-sm text-gray-600">
            {task.type === "udhaar" ? `${formatDay(task.row.since, today)} ya usse pehle se` : `Aakhri order: ${formatDay(task.row.last_on, today)}`}
          </p>
        </div>
        {task.type === "udhaar" && <p className="shrink-0 text-lg font-bold text-red-700">{formatPaise(task.row.balance_paise)}</p>}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <ReminderButton phone={task.row.phone} message={message} label={udhaar ? "Reminder bhejo" : "Wapas bulao"} onSent={() => note(true)} />
      <Button size="sm" variant="secondary" onClick={() => note(false)} disabled={busy}>
        Abhi nahi
      </Button>
    </>
  );
}
