import { useState } from "react";
import { dbErrorMessage } from "../lib/errors";
import { formatPaise } from "../lib/money";
import { orderCode, reviewPayment, type Order } from "../lib/orders";
import { useToast } from "./Toast";
import { Alert, Button } from "./ui";

// A customer says they paid by UPI: the owner looks for the UTR in their bank or UPI app and
// decides. Used in the orders list and on the order's own page.
export default function PaymentReview({ order, onDone }: { order: Order; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function review(verify: boolean) {
    setBusy(true);
    setError("");
    const failed = await reviewPayment(order.id, verify);
    setBusy(false);
    if (failed) return setError(dbErrorMessage(failed));
    toast(`Order #${orderCode(order.id)}: payment ${verify ? "verified" : "rejected"}.`);
    onDone();
  }

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
      <p className="text-base text-amber-900">
        Customer ne UPI payment bataya hai. Order total <strong>{formatPaise(order.total_paise)}</strong>, UTR{" "}
        <strong className="break-all select-all">{order.payment_utr}</strong>
      </p>
      <p className="mt-1 mb-3 text-sm text-amber-900">
        App khud check nahi kar sakta. Apne bank ya UPI app mein UTR aur amount dekho, phir Verify dabao.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={() => review(true)} disabled={busy}>
          Verify
        </Button>
        <Button size="sm" variant="secondary" onClick={() => review(false)} disabled={busy}>
          Reject
        </Button>
      </div>
    </div>
  );
}
