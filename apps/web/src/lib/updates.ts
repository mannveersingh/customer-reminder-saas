import { useSyncExternalStore } from "react";

// The service worker (src/sw/sw.js) and "Naya version aa gaya". Started only by the dashboard:
// a shop's customers download nothing extra.

let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();
let started = false;

function found(worker: ServiceWorker | null) {
  waiting = worker;
  listeners.forEach((l) => l());
}

export function startServiceWorker() {
  if (started || !import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  started = true;
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(
    (registration) => {
      const watch = (worker: ServiceWorker | null) =>
        worker?.addEventListener("statechange", () => {
          // Without a controller this is the very first install: nothing to refresh.
          if (worker.state === "installed" && navigator.serviceWorker.controller) found(worker);
        });
      if (registration.waiting && navigator.serviceWorker.controller) found(registration.waiting);
      watch(registration.installing);
      registration.addEventListener("updatefound", () => watch(registration.installing));
      // An installed app can stay open for days: look again when it comes back on screen.
      let last = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState !== "visible" || Date.now() - last < 30 * 60_000) return;
        last = Date.now();
        void registration.update().catch(() => {});
      });
    },
    () => {}, // no service worker: the site works as before
  );
}

export function useUpdate() {
  const worker = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => waiting,
  );
  return {
    ready: worker !== null,
    refresh() {
      // Reload only here, in the tab where the owner tapped: other tabs may hold a half-filled form.
      navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
      worker?.postMessage("SKIP_WAITING");
      setTimeout(() => window.location.reload(), 3000); // if the change never comes
    },
  };
}
