import { loadTurnstile, SITE_KEY, type TurnstileApi } from "./turnstileScript";

// The Turnstile check, one for the whole page and not tied to any form: a shop page starts it
// when something is in the cart, so the token is usually there before the form is filled in.
// This only gets the token. Our Worker (orders) and Supabase (login, signup) verify it.

// idle: nothing running, no token. checking: a try is running. ready: a token for one request.
// failed: two tries gave no token. The second may still finish; then this turns to ready.
// told: the visitor has seen the failure, so also tell them how it goes on, until a token is used.
export type CheckState = { status: "idle" | "checking" | "ready" | "failed"; code?: string; interactive: boolean; told: boolean };

// How long a try may take. The first runs while the visitor fills in the form, and a good check on
// a slow connection can need 8 seconds or more: cutting it off starts the download all over.
export const FIRST_TRY_MS = 15_000;
export const RETRY_MS = 8_000;
const RETRY_PAUSE_MS = 500;
const TOKEN_MS = 270_000; // Cloudflare's tokens last 300 seconds

type Deps = {
  sitekey: string;
  load: (again: boolean) => Promise<TurnstileApi>;
  makeBox: () => HTMLElement;
  onVisible?: (back: () => void) => void; // the visitor comes back to this tab
};

export function createSecurityCheck({ sitekey, load, makeBox, onVisible }: Deps) {
  let state: CheckState = { status: "idle", interactive: false, told: false };
  let token: string | null = null;
  let tokenAt = 0;
  let api: TurnstileApi | undefined;
  let box: HTMLElement | undefined;
  let widgetId: string | undefined;
  let retried = false;
  let pausing = false; // the first try is over, the second has not started
  let round = 0; // a slow script of an earlier try must not start a second widget
  let timer: ReturnType<typeof setTimeout> | undefined;
  const forms = new Set<() => void>(); // open forms that need a token

  function show() {
    // Only a widget that asks for a tap is ever visible, and only next to a form.
    if (box) box.className = state.interactive && forms.size > 0 ? "fixed inset-x-0 bottom-4 z-50 flex justify-center" : "pointer-events-none fixed bottom-0 left-0 opacity-0";
  }

  function set(next: Partial<CheckState> & Pick<CheckState, "status">) {
    state = { interactive: false, told: next.status !== "idle" && (state.told || next.status === "failed"), ...next };
    show();
    for (const changed of [...forms]) changed();
  }

  function limit() {
    clearTimeout(timer);
    timer = setTimeout(() => problem("timeout"), retried ? RETRY_MS : FIRST_TRY_MS);
  }

  // The first problem starts one more try by itself; the second is shown to the visitor.
  function problem(code: string) {
    if (state.status !== "checking" || pausing) return;
    clearTimeout(timer);
    if (retried) return set({ status: "failed", code });
    retried = true;
    pausing = true;
    set({ status: "checking" });
    timer = setTimeout(attempt, RETRY_PAUSE_MS);
  }

  function attempt() {
    const mine = ++round;
    pausing = false;
    limit();
    if (api && widgetId !== undefined) return api.reset(widgetId);
    load(retried).then(
      (turnstile) => {
        if (mine !== round || widgetId !== undefined) return;
        api = turnstile;
        box ??= makeBox();
        show();
        try {
          widgetId = turnstile.render(box, options);
        } catch {
          problem("render");
        }
      },
      () => {
        if (mine === round) problem("script");
      },
    );
  }

  const options = {
    sitekey,
    theme: "light",
    appearance: "interaction-only", // no endless "Verifying…" box
    // This file decides when to try again.
    retry: "never",
    "refresh-expired": "never",
    "refresh-timeout": "never",
    callback: (value: string) => {
      clearTimeout(timer);
      pausing = false;
      token = value;
      tokenAt = Date.now();
      set({ status: "ready" });
    },
    "expired-callback": expired,
    "error-callback": (code: unknown) => {
      problem(String(code));
      return true; // handled
    },
    "timeout-callback": () => problem("timeout"),
    // Only if the widget's mode in Cloudflare is ever changed to Managed: a person needs time.
    "before-interactive-callback": () => {
      clearTimeout(timer);
      if (state.status === "checking") set({ status: "checking", interactive: true });
    },
    "after-interactive-callback": () => {
      if (state.status !== "checking") return;
      set({ status: "checking" });
      limit();
    },
  };

  // Get the next token in the background, but only while a form waits for it and someone looks:
  // each check downloads more than 1 MB on the customer's phone.
  function expired() {
    if (state.status !== "ready") return;
    token = null;
    set({ status: "idle" });
    if (forms.size > 0 && (typeof document === "undefined" || document.visibilityState === "visible")) start();
  }

  // Phones stop timers in the background, so also look at the clock.
  function dropOldToken() {
    if (state.status === "ready" && Date.now() - tokenAt >= TOKEN_MS) {
      token = null;
      set({ status: "idle" });
    }
  }

  // Starts a check, unless one is running or a good token is there.
  function start() {
    dropOldToken();
    if (state.status === "checking" || state.status === "ready") return;
    retried = false;
    set({ status: "checking" });
    attempt();
  }

  onVisible?.(() => {
    dropOldToken();
    if (forms.size > 0 && state.status === "idle") start();
  });

  return {
    start,
    state: () => state,
    // A form is open. Returns how to end that.
    open(changed: () => void) {
      forms.add(changed);
      start();
      show();
      return () => {
        forms.delete(changed);
        show();
      };
    },
    // The token for one request; it can't be taken twice. Waits for the running check. Null: it
    // failed, and nothing may be sent.
    async take(): Promise<string | null> {
      start();
      while (state.status === "checking") {
        await new Promise<void>((resolve) => {
          const done = () => {
            forms.delete(done);
            resolve();
          };
          forms.add(done);
        });
      }
      const taken = state.status === "ready" ? token : null;
      if (taken) {
        token = null;
        set({ status: "idle" });
      }
      return taken;
    },
  };
}

export const securityCheck = createSecurityCheck({
  sitekey: SITE_KEY,
  load: loadTurnstile,
  makeBox: () => document.body.appendChild(document.createElement("div")),
  onVisible: (back) => {
    if (typeof document === "undefined") return; // tests
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && back());
  },
});

export function startSecurityCheck() {
  if (SITE_KEY) securityCheck.start();
}
