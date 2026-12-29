import { SITE_URL } from "../config";
import type { TurnstileApi } from "./turnstileScript";

// The Turnstile check on a shop's own domain. Turnstile only works on addresses that are listed for
// our site key, and shops' domains can't all be listed. So the check runs in a small frame from our
// own site (src/edge/worker.ts, public/security-check.js), which opens only inside domains of our
// shops, and hands the token to this page. The server checks the token exactly as on our own site.
// To securityCheck.ts this looks like Turnstile itself.

type Message = { shopCheck?: string; value?: unknown };
const EVENTS: Record<string, string> = {
  token: "callback",
  error: "error-callback",
  expired: "expired-callback",
  timeout: "timeout-callback",
  tap: "before-interactive-callback",
  tapped: "after-interactive-callback",
};

export function framedTurnstile(host: string): TurnstileApi {
  const frames = new Map<string, { frame: HTMLIFrameElement; ready: boolean; stop: () => void }>();
  const src = `${SITE_URL}/security-check?for=${encodeURIComponent(host)}`;
  return {
    render(box, options) {
      const id = `f${frames.size + 1}`;
      const frame = document.createElement("iframe");
      frame.title = "Security check";
      frame.className = "h-[70px] w-[300px] border-0";
      frame.src = src;
      const entry = { frame, ready: false, stop: () => window.removeEventListener("message", onMessage) };
      function onMessage(e: MessageEvent) {
        if (e.origin !== SITE_URL || e.source !== frame.contentWindow) return;
        const { shopCheck, value } = (e.data ?? {}) as Message;
        if (shopCheck === "ready") entry.ready = true;
        const handler = shopCheck && Object.hasOwn(EVENTS, shopCheck) ? options[EVENTS[shopCheck]] : undefined;
        if (typeof handler === "function") handler(value);
      }
      window.addEventListener("message", onMessage);
      box.append(frame);
      frames.set(id, entry);
      return id;
    },
    reset(id) {
      const entry = frames.get(id);
      if (!entry) return;
      if (entry.ready) entry.frame.contentWindow?.postMessage("shopCheck:reset", SITE_URL);
      else entry.frame.src = src; // it never got that far: load it again
    },
    remove(id) {
      const entry = frames.get(id);
      entry?.stop();
      entry?.frame.remove();
      frames.delete(id);
    },
  };
}
