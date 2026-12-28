import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "./ui";

const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
// Without a site key the forms work in local dev (npm run dev:web), never in a production build.
const DEV_WITHOUT_KEY = !SITE_KEY && import.meta.env.DEV;

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptLoad: Promise<TurnstileApi> | undefined;

// Loads Cloudflare's script once, only on pages that need it.
function loadTurnstile(): Promise<TurnstileApi> {
  scriptLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile missing")));
    script.onerror = () => {
      scriptLoad = undefined; // try again next time
      script.remove();
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  });
  return scriptLoad;
}

// `action` names the form; our Worker accepts only tokens solved for "order".
function TurnstileWidget({ action, onToken }: { action?: string; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let widgetId: string | undefined;
    let cancelled = false;
    loadTurnstile().then(
      (turnstile) => {
        if (cancelled || !box.current) return;
        widgetId = turnstile.render(box.current, {
          sitekey: SITE_KEY,
          ...(action && { action }),
          theme: "light",
          size: "flexible",
          callback: (token: string) => onToken(token),
          "expired-callback": () => onToken(null),
          "error-callback": () => onToken(null),
        });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [action, onToken]);

  if (failed) {
    return <Alert tone="error">The security check could not load. Please check your internet and reload the page.</Alert>;
  }
  return <div ref={box} className="mb-5 min-h-[65px]" />;
}

// Turnstile for a form. `checkedBy` is who checks the token: Supabase (login, signup)
// can be told not to check it in dev; our Worker (shop orders) always checks it.
export function useCaptcha(checkedBy: "supabase" | "worker" = "supabase") {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  let widget: ReactNode;
  let blocker: string | null; // why the form can't be sent yet, or null
  if (SITE_KEY) {
    widget = <TurnstileWidget key={round} action={checkedBy === "worker" ? "order" : undefined} onToken={setToken} />;
    blocker = token ? null : "Please complete the security check first.";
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

  return {
    widget,
    blocker,
    token: token ?? undefined,
    // A token works only once, so get a fresh one after every attempt.
    reset() {
      setToken(null);
      setRound((r) => r + 1);
    },
  };
}
