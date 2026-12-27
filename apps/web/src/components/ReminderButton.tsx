import { useState } from "react";
import { whatsappLink } from "../lib/reminders";
import { Button, buttonClass } from "./ui";

type Props = {
  phone: string;
  message: string;
  // Called when the owner says they sent it. Leave out to skip the question.
  onSent?: () => Promise<void> | void;
  label?: string;
};

// Opens WhatsApp with the message filled in, then asks "Message bheja?".
// Nothing is ever sent automatically: the owner taps send in WhatsApp.
export function ReminderButton({ phone, message, onSent, label = "WhatsApp reminder" }: Props) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (asking && onSent) {
    return (
      <div className="rounded-xl border border-accent/30 bg-accent-soft p-3">
        <p className="mb-2 text-base font-semibold">Message bheja? (Did you send it?)</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onSent();
              setBusy(false);
              setAsking(false);
            }}
          >
            Haan, bheja
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAsking(false)} disabled={busy}>
            Nahi
          </Button>
        </div>
      </div>
    );
  }

  return (
    // A real link (not window.open) so phones open the WhatsApp app.
    <a
      href={whatsappLink(phone, message)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => setAsking(true)}
      className={buttonClass()}
    >
      {label}
    </a>
  );
}
