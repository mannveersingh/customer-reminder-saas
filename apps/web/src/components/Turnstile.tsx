import { useEffect, useRef, useState, type RefObject, type ReactNode } from "react";
import { loadTurnstile, SITE_KEY, type TurnstileApi } from "../lib/turnstileScript";
import { Alert } from "./ui";

// Without a site key the forms work in local dev (npm run dev:web), never in a production build.
const DEV_WITHOUT_KEY = !SITE_KEY && import.meta.env.DEV;

// verifying: checking, no token yet. ready: a fresh token, good for one request.
// retrying: the check failed or its token expired; a new check starts in a moment.
// failed: the check keeps failing, or Cloudflare's script didn't load.
export type CaptchaStatus = "verifying" | "ready" | "retrying" | "failed";
type CaptchaState = { status: CaptchaStatus; token: string | null; code?: string };
type WidgetControl = { reset: () => void };

// A failed check can take 10 seconds or more, so retry twice, then let the visitor decide.
const AUTO_RETRIES = 2;
// After this long without a token, say that it is slow and offer a retry.
const SLOW_MS = 10_000;

// One Turnstile widget, rendered once for the life of the form (the same for login, signup and
// shop orders). A failed or expired check is retried on this same widget with turnstile.reset(),
// a few times; then the visitor gets a button to try again.
function TurnstileWidget({ control, onChange }: { control: RefObject<WidgetControl | null>; onChange: (state: CaptchaState) => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let api: TurnstileApi | undefined;
    let widgetId: string | undefined;
    let cancelled = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function freshCheck() {
      clearTimeout(timer);
      if (api && widgetId) api.reset(widgetId);
    }

    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !box.current) return;
        api = turnstile;
        try {
          widgetId = turnstile.render(box.current, {
            sitekey: SITE_KEY,
            theme: "light",
            size: "flexible",
            // We decide when to check again (below), so Cloudflare's own retries are off.
            retry: "never",
            "refresh-expired": "never",
            callback: (token: string) => {
              retries = 0;
              onChange({ status: "ready", token });
            },
            // Tokens last about 5 minutes. Get a new one before the visitor needs it.
            "expired-callback": () => {
              onChange({ status: "retrying", token: null });
              timer = setTimeout(freshCheck, 0);
            },
            "error-callback": (code: unknown) => {
              if (retries >= AUTO_RETRIES) {
                onChange({ status: "failed", token: null, code: String(code) });
                return;
              }
              retries += 1;
              onChange({ status: "retrying", token: null, code: String(code) });
              timer = setTimeout(freshCheck, 1000 * retries);
            },
          });
        } catch {
          onChange({ status: "failed", token: null });
          return;
        }
        control.current = {
          reset() {
            retries = 0;
            onChange({ status: "verifying", token: null });
            freshCheck();
          },
        };
      },
      () => {
        if (!cancelled) onChange({ status: "failed", token: null, code: "script" });
      },
    );

    return () => {
      cancelled = true;
      clearTimeout(timer);
      control.current = null;
      try {
        if (api && widgetId) api.remove(widgetId);
      } catch {
        // Cloudflare's script failed while closing the check: the order is already placed, so go on
      }
    };
  }, [control, onChange]);

  return <div ref={box} className="min-h-[65px]" />;
}

// Turnstile for a form. `checkedBy` is who checks the token: Supabase (login, signup)
// can be told not to check it in dev; our Worker (shop orders) always checks it.
export function useCaptcha(checkedBy: "supabase" | "worker" = "supabase") {
  const [state, setState] = useState<CaptchaState>({ status: "verifying", token: null });
  // Changes only to load Cloudflare's script again after it failed to load.
  const [round, setRound] = useState(0);
  const control = useRef<WidgetControl | null>(null);

  const checking = SITE_KEY !== "" && (state.status === "verifying" || state.status === "retrying");
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0); // counts retries by hand, to start the 10 seconds again
  useEffect(() => {
    setSlow(false);
    if (!checking) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [checking, attempt]);

  // A new check on the same widget; a new widget only if Cloudflare's script never loaded.
  function freshCheck() {
    setAttempt((n) => n + 1);
    if (control.current) return control.current.reset();
    setState({ status: "verifying", token: null });
    setRound((r) => r + 1);
  }

  let widget: ReactNode;
  let blocker: string | null; // why the form can't be sent yet, or null
  if (SITE_KEY) {
    widget = (
      <div className="mb-5">
        <TurnstileWidget key={round} control={control} onChange={setState} />
        {state.status === "retrying" && (
          <p role="status" className="mt-2 text-base font-medium text-amber-900">
            Security check phir se ho raha hai, ek second ruko.
          </p>
        )}
        {checking && slow && (
          <div role="status" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-base text-amber-900">
            <p>Thoda time lag raha hai, page band mat karo. Upar box dikhe to us par tick karo.</p>
            <button type="button" onClick={freshCheck} className="mt-2 min-h-11 font-semibold text-accent underline">
              Retry
            </button>
          </div>
        )}
        {state.status === "failed" && (
          <div role="alert" className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-base text-amber-900">
            <p>
              {state.code === "script"
                ? "Security check load nahi hua. Page reload karo, ya thodi der baad try karo."
                : "Security check abhi pass nahi ho raha. Phir try karo. Na ho to page reload karo, ya link Chrome mein kholo."}
              {state.code && state.code !== "script" && <span className="block text-sm text-amber-800">Code {state.code}</span>}
            </p>
            <button type="button" onClick={freshCheck} className="mt-2 min-h-11 font-semibold text-accent underline">
              Security check phir try karo
            </button>
          </div>
        )}
      </div>
    );
    blocker = state.token ? null : "Please complete the security check first.";
  } else if (DEV_WITHOUT_KEY && checkedBy === "worker") {
    const fix = "Orders need a Turnstile token even locally. Set VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA (Cloudflare's test key) in apps/web/.env.local.";
    widget = (
      <Alert tone="warning">
        <strong>Dev mode:</strong> {fix}
      </Alert>
    );
    blocker = fix;
  } else if (DEV_WITHOUT_KEY) {
    widget = (
      <Alert tone="warning">
        <strong>Dev mode:</strong> the Turnstile bot check is off because VITE_TURNSTILE_SITE_KEY is not set. This
        works only while CAPTCHA protection is off in Supabase. Set the key before going live.
      </Alert>
    );
    blocker = null;
  } else {
    widget = <Alert tone="error">The security check is not set up, so this form is turned off.</Alert>;
    blocker = "The security check is not set up.";
  }

  // The submit button's text while the form can't be sent yet; null when it can. Forms turn
  // the button off for as long as this is set.
  let waitText: string | null = null;
  if (checking) waitText = "Security check ho raha hai…";
  else if (blocker) waitText = "Security check baaki hai";

  return {
    widget,
    blocker,
    waitText,
    token: state.token ?? undefined,
    // Without a site key there is no widget, so nothing is verifying.
    status: SITE_KEY ? state.status : ("failed" as CaptchaStatus),
    // A token works only once: get a new one after every attempt, before the next one can be sent.
    reset: freshCheck,
  };
}
