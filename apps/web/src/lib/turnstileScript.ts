import { framedTurnstile } from "./framedCheck";
import { OWN_SHOP } from "./ownDomain";

// Cloudflare Turnstile's script. In its own small file so main.tsx can start loading it at once,
// while the rest of the page is still on its way.
export const SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

export type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptLoad: Promise<TurnstileApi> | undefined;

// Loads the script once, only on pages that need it. `again`: the first download failed or hangs,
// so ask for it once more; whichever arrives first is used.
export function loadTurnstile(again = false): Promise<TurnstileApi> {
  if (OWN_SHOP) return Promise.resolve(framedTurnstile(window.location.hostname));
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (again) scriptLoad = undefined;
  scriptLoad ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile missing")));
    script.onerror = () => {
      script.remove();
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  });
  return scriptLoad;
}

// The pages with a security check: login, signup, forgot password, and shop pages (checkout).
export const needsTurnstile = (path: string) => /^\/(login|signup|forgot-password)\/?$|^\/s\/[^/]+/.test(path);

export function preloadTurnstile(path: string) {
  if (SITE_KEY && needsTurnstile(path)) loadTurnstile().catch(() => {}); // securityCheck.ts tries again
}
