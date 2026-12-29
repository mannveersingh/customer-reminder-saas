import { useSyncExternalStore } from "react";

// "LinkifyKart app install karo". Chrome and Edge tell us when the app can be installed
// (beforeinstallprompt), often before the dashboard has loaded, so main.tsx starts listening.

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const HIDDEN_KEY = "install:hidden-until";
export const HIDE_DAYS = 30;

let prompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // our own banner instead of the browser's
    prompt = event as InstallPrompt;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    prompt = null;
    hide(Number.MAX_SAFE_INTEGER);
  });
}

function hide(until: number) {
  try {
    localStorage.setItem(HIDDEN_KEY, String(until));
  } catch {
    // storage blocked: hidden for this visit only
  }
  hiddenNow = true;
  changed();
}
let hiddenNow = false;

// True while the banner is switched off: for 30 days after "Baad mein", always after installing.
export function isHidden(saved: string | null, now: number): boolean {
  const until = Number(saved);
  return Number.isFinite(until) && until > now;
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

// iPhones and iPads have no install button for websites: the owner uses the Share menu. New
// iPads say that they are a Mac, but a Mac has no touch screen.
export function isIos(userAgent: string, touchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
}

type Mode = "none" | "button" | "ios";

function mode(): Mode {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(HIDDEN_KEY);
  } catch {
    // storage blocked
  }
  if (hiddenNow || isHidden(saved, Date.now()) || isStandalone()) return "none";
  if (prompt) return "button";
  return isIos(navigator.userAgent, navigator.maxTouchPoints) ? "ios" : "none";
}

export function useInstall() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mode,
  );
  return {
    mode: current,
    dismiss: () => hide(Date.now() + HIDE_DAYS * 86_400_000),
    async install() {
      if (!prompt) return;
      const event = prompt;
      prompt = null; // the browser allows each prompt only once
      await event.prompt();
      const { outcome } = await event.userChoice;
      hide(outcome === "accepted" ? Number.MAX_SAFE_INTEGER : Date.now() + HIDE_DAYS * 86_400_000);
    },
  };
}
