import { useState } from "react";
import { Link } from "react-router-dom";
import type { Business } from "../lib/business";
import { addDays, DUE_GROUPS, dueGroup, dueLabel, formatTime, type DueGroup } from "../lib/dates";
import { updateDue, type DueChanges, type DueItem } from "../lib/dues";
import { dbErrorMessage } from "../lib/errors";
import { formatPaise } from "../lib/money";
import { DUE_KINDS, reminderMessage, whatsappLink } from "../lib/reminders";
import { Alert, Badge, Button, buttonClass } from "./ui";

type CardProps = {
  due: DueItem;
  business: Business;
  today: string;
  onChange: (due: DueItem) => void;
  showCustomer?: boolean;
};

export function DueCard({ due, business, today, onChange, showCustomer = true }: CardProps) {
  const [mode, setMode] = useState<"actions" | "asking" | "snooze">("actions");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { customer } = due;
  const late = due.due_date < today;

  const message = reminderMessage({
    kind: due.kind,
    title: due.title,
    dueDate: due.due_date,
    amountPaise: due.amount_paise,
    customerName: customer.name,
    businessName: business.name,
    upiId: business.upi_id,
    today,
  });

  async function save(changes: DueChanges) {
    setBusy(true);
    setError("");
    const { due: saved, error } = await updateDue(business.id, due.id, changes);
    setBusy(false);
    if (error || !saved) return setError(error ? dbErrorMessage(error) : "Could not save. Please try again.");
    setMode("actions");
    onChange(saved);
  }

  return (
    <li className="rounded-2xl border border-gray-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {showCustomer && (
            <Link to={`/dashboard/customers/${customer.id}`} className="block truncate text-lg font-semibold underline-offset-2 hover:underline">
              {customer.name}
            </Link>
          )}
          <p className="text-base text-gray-800">
            {DUE_KINDS[due.kind].label}: {due.title}
            {due.amount_paise ? ` · ${formatPaise(due.amount_paise)}` : ""}
          </p>
        </div>
        <p className={`shrink-0 text-base font-semibold ${late ? "text-red-700" : "text-gray-700"}`}>
          {dueLabel(due.due_date, today)}
        </p>
      </div>

      {(customer.opt_out_reminders || due.status !== "pending") && (
        <div className="mt-2 flex flex-wrap gap-2">
          {customer.opt_out_reminders && <Badge>Opted out</Badge>}
          {due.status === "sent" && due.sent_at && <Badge tone="green">Sent {formatTime(due.sent_at)}</Badge>}
          {due.status === "snoozed" && <Badge tone="amber">Snoozed</Badge>}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {mode === "asking" && (
        <div className="mt-3 rounded-xl border border-accent/30 bg-accent-soft p-3">
          <p className="mb-2 text-base font-semibold">Message bheja? (Did you send it?)</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" onClick={() => save({ status: "sent" })} disabled={busy}>
              Haan, bheja
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setMode("actions")} disabled={busy}>
              Nahi
            </Button>
          </div>
        </div>
      )}

      {mode === "snooze" && (
        <div className="mt-3">
          <p className="mb-2 text-base font-semibold">Remind again on</p>
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" variant="secondary" onClick={() => save({ status: "snoozed", due_date: addDays(today, 1) })} disabled={busy}>
              Tomorrow
            </Button>
            <Button size="sm" variant="secondary" onClick={() => save({ status: "snoozed", due_date: addDays(today, 7) })} disabled={busy}>
              Next week
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setMode("actions")} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {mode === "actions" && (
        <div className="mt-3 space-y-2">
          {!customer.opt_out_reminders && (
            // A real link (not window.open) so phones open the WhatsApp app. The owner
            // still has to tap send there; we only ask afterwards whether they did.
            <a
              href={whatsappLink(customer.phone, message)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMode("asking")}
              className={buttonClass()}
            >
              WhatsApp reminder
            </a>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" variant="secondary" onClick={() => save({ status: "done" })} disabled={busy}>
              Done
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setMode("snooze")} disabled={busy}>
              Snooze
            </Button>
            <Button size="sm" variant="secondary" onClick={() => save({ status: "dismissed" })} disabled={busy}>
              Dismiss
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

type GroupsProps = Omit<CardProps, "due"> & { dues: DueItem[]; groups?: DueGroup[] };

// Due items under Overdue / Today / This week / Later headings. Empty groups are left out.
export function DueGroups({ dues, groups = ["overdue", "today", "week", "later"], ...card }: GroupsProps) {
  return (
    <>
      {DUE_GROUPS.filter((g) => groups.includes(g.id)).map((g) => {
        const items = dues.filter((d) => dueGroup(d.due_date, card.today) === g.id);
        if (items.length === 0) return null;
        return (
          <section key={g.id} className="mb-6">
            <h2 className={`mb-2 text-lg font-bold ${g.id === "overdue" ? "text-red-700" : ""}`}>
              {g.title} ({items.length})
            </h2>
            <ul className="space-y-3">
              {items.map((d) => (
                <DueCard key={d.id} due={d} {...card} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
