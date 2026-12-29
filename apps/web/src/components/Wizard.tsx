import { useState, type ReactNode } from "react";
import { Button } from "./ui";

// The numbered steps of "Payment connect karo" and "Apna domain".

type StepProps = { number: number; title: string; done: boolean; onDone?: (done: boolean) => void; canTick?: boolean; children: ReactNode };

export function Step({ number, title, done, onDone, canTick = true, children }: StepProps) {
  return (
    <section className={`mb-4 rounded-2xl border-2 p-4 ${done ? "border-accent/40 bg-accent-soft/40" : "border-gray-200"}`}>
      <h2 className="mb-3 flex items-center gap-3 text-lg font-bold">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${done ? "bg-accent text-white" : "bg-gray-100 text-gray-800"}`}>{done ? "✓" : number}</span>
        <span>
          <span className="sr-only">Step {number}: </span>
          {title}
        </span>
      </h2>
      <div className="text-base text-gray-800">{children}</div>
      {onDone && (
        <label className="mt-3 flex min-h-12 items-center gap-3 rounded-xl border border-gray-300 bg-white px-4">
          <input type="checkbox" checked={done} disabled={!canTick} onChange={(e) => onDone(e.target.checked)} className="size-6 shrink-0 accent-accent" />
          <span className="text-lg font-semibold">Ho gaya</span>
        </label>
      )}
    </section>
  );
}

export function CopyValue({ label, meaning, value }: { label: string; meaning: string; value: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
      setTimeout(() => setState(""), 2000);
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="my-3 rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-base font-semibold">{label}</p>
      <p className="mb-2 text-sm text-gray-600">{meaning}</p>
      <p className="mb-2 rounded-lg bg-gray-50 p-2 font-mono text-sm break-all select-all">{value}</p>
      <Button size="sm" variant="secondary" onClick={copy} aria-label={`${label} copy karo`}>
        {state === "copied" ? "Copy ho gaya ✓" : "Copy karo"}
      </Button>
      {state === "failed" && <p className="mt-1 text-sm">Copy nahi hua. Text ko daba kar rakho aur copy karo.</p>}
    </div>
  );
}
