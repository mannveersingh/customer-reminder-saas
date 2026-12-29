import { useEffect } from "react";
import { APP_NAME } from "../config";
import { useInstall } from "../lib/install";
import { startServiceWorker, useUpdate } from "../lib/updates";
import { LogoMark } from "./Logo";
import { Button } from "./ui";

// Two notes at the top of the dashboard: a new version, and installing the app.

export function UpdateBanner() {
  const { ready, refresh } = useUpdate();
  useEffect(startServiceWorker, []);
  if (!ready) return null;
  return (
    <div role="status" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-accent/30 bg-accent-soft p-3 pl-4 print:hidden">
      <p className="text-base font-semibold text-accent-dark">Naya version aa gaya.</p>
      <div className="w-32 shrink-0">
        <Button size="sm" onClick={refresh}>
          Refresh karo
        </Button>
      </div>
    </div>
  );
}

export function InstallBanner() {
  const { mode, install, dismiss } = useInstall();
  if (mode === "none") return null;
  return (
    <section aria-label="App install" className="mb-5 rounded-2xl border border-gray-200 bg-gray-50 p-4 print:hidden">
      <div className="flex items-start gap-3">
        <LogoMark className="size-12" />
        <div className="min-w-0">
          <h2 className="text-lg leading-snug font-bold">{APP_NAME} app install karo</h2>
          <p className="text-base text-gray-700">Ek tap mein dashboard khulega. Play Store ki zaroorat nahi.</p>
        </div>
      </div>
      {mode === "ios" && <IosSteps />}
      <div className={`mt-3 grid gap-2 ${mode === "button" ? "grid-cols-2" : ""}`}>
        {mode === "button" && (
          <Button size="sm" onClick={() => void install()}>
            Install karo
          </Button>
        )}
        <Button size="sm" variant="secondary" onClick={dismiss}>
          Baad mein
        </Button>
      </div>
    </section>
  );
}

function IosSteps() {
  const icon = "size-7 shrink-0 text-accent";
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <ol className="mt-3 space-y-3 text-base">
      <li className="flex items-center gap-3">
        <svg viewBox="0 0 24 24" aria-hidden="true" className={icon} {...line}>
          <path d="M12 15V3m0 0L8 7m4-4 4 4M7 11H5v10h14V11h-2" />
        </svg>
        <span>
          <strong>1.</strong> Safari mein neeche (iPad par upar) <strong>Share</strong> button dabao.
        </span>
      </li>
      <li className="flex items-center gap-3">
        <svg viewBox="0 0 24 24" aria-hidden="true" className={icon} {...line}>
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M12 8v8m-4-4h8" />
        </svg>
        <span>
          <strong>2.</strong> List mein neeche jaakar <strong>Add to Home Screen</strong> chuno.
        </span>
      </li>
      <li className="flex items-center gap-3">
        <LogoMark className="size-7" />
        <span>
          <strong>3.</strong> Upar <strong>Add</strong> dabao. {APP_NAME} ka icon home screen par aa jayega.
        </span>
      </li>
    </ol>
  );
}
