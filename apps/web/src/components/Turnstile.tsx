import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { securityCheck, type CheckState } from "../lib/securityCheck";
import { SITE_KEY } from "../lib/turnstileScript";
import { Alert, buttonClass } from "./ui";

// Without a site key the forms work in local dev (npm run dev:web), never in a production build.
const DEV_WITHOUT_KEY = !SITE_KEY && import.meta.env.DEV;

const subscribe = (changed: () => void) => (SITE_KEY ? securityCheck.open(changed) : () => {});

// What the visitor sees of the check: nothing while it runs, one message if it failed twice, and
// after that how it goes on.
// `whatsapp`: a link that sends the order to the shop as a message instead. It creates no order here.
export function CheckNotice({ state, onRetry, whatsapp }: { state: CheckState; onRetry: () => void; whatsapp?: string | null }) {
  if (state.interactive) {
    return (
      <p role="status" className="mb-5 text-base font-medium text-amber-900">
        Page ke neeche security box par tick karo.
      </p>
    );
  }
  if (state.told && (state.status === "checking" || state.status === "ready")) {
    return (
      <p role="status" className="mb-5 rounded-xl border border-gray-200 bg-gray-50 p-3 text-base">
        {state.status === "ready" ? "Security check ho gaya ✓ Ab neeche ka button dabao." : "Security check ho raha hai…"}
      </p>
    );
  }
  if (state.status !== "failed") return null;
  return (
    <div role="alert" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-base text-amber-900">
      <p>Security check nahi ho paya. Aapki bhari hui jaankari yahin hai. Internet check karo aur phir try karo.</p>
      {state.code && <p className="text-sm text-amber-800">Code {state.code}</p>}
      <button type="button" onClick={onRetry} className="mt-2 min-h-11 font-semibold text-accent underline">
        Security check phir try karo
      </button>
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "mt-2")}>
          WhatsApp par order bhejo
        </a>
      )}
    </div>
  );
}

// Turnstile for a form. The submit button stays on: getToken() waits for the check, which has
// been running since the page opened. `checkedBy` is who checks the token: Supabase (login,
// signup) can be told not to check it in dev; our Worker (shop orders) always checks it.
export function useCaptcha(checkedBy: "supabase" | "worker" = "supabase", whatsapp?: string | null) {
  const state = useSyncExternalStore(subscribe, securityCheck.state, securityCheck.state);
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  let widget: ReactNode = null;
  let blocker: string | null = null; // the form can't work at all: a setup mistake
  if (SITE_KEY) {
    widget = <CheckNotice state={state} onRetry={securityCheck.start} whatsapp={whatsapp} />;
  } else if (DEV_WITHOUT_KEY && checkedBy === "worker") {
    blocker = "Orders need a Turnstile token even locally. Set VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA (Cloudflare's test key) in apps/web/.env.local.";
    widget = (
      <Alert tone="warning">
        <strong>Dev mode:</strong> {blocker}
      </Alert>
    );
  } else if (DEV_WITHOUT_KEY) {
    widget = (
      <Alert tone="warning">
        <strong>Dev mode:</strong> the Turnstile bot check is off because VITE_TURNSTILE_SITE_KEY is not set. This
        works only while CAPTCHA protection is off in Supabase. Set the key before going live.
      </Alert>
    );
  } else {
    widget = <Alert tone="error">The security check is not set up, so this form is turned off.</Alert>;
    blocker = "The security check is not set up.";
  }

  return {
    widget,
    blocker,
    checking: SITE_KEY !== "" && state.status === "checking",
    // Null: no token (the notice above says why), or the visitor has left the form. Then nothing
    // may be sent. A token works once, so every request asks again.
    async getToken(): Promise<{ token?: string } | null> {
      if (blocker) return null;
      if (!SITE_KEY) return {}; // dev only, see above
      const token = await securityCheck.take();
      return token && open.current ? { token } : null;
    },
    // After a request that failed: get the next token ready.
    refresh: () => void (SITE_KEY && securityCheck.start()),
  };
}
