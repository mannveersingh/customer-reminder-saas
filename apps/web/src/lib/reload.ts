// When one of the app's own files doesn't load (weak network, or a new version went live while
// the page was open), the browser may keep the bad answer. So fetch the file again past the
// browser's cache, then reload the page.

const LOAD_ERROR = /dynamically imported module|importing a module script failed|unable to preload/i;
const AUTO_KEY = "auto-reload-at";

export const isLoadError = (error: unknown) => error instanceof Error && LOAD_ERROR.test(error.message);

export async function reloadPage(error?: unknown) {
  const file = error instanceof Error ? /https?:\/\/[^\s"']+\.js/.exec(error.message)?.[0] : undefined;
  if (file?.startsWith(`${window.location.origin}/`)) {
    const wait = new Promise((resolve) => setTimeout(resolve, 5000));
    await Promise.race([fetch(file, { cache: "reload" }).catch(() => {}), wait]);
  }
  window.location.reload();
}

// True at most once a minute, so a file that stays missing can't cause endless reloads.
export function mayAutoReload(now = Date.now()) {
  try {
    if (now - Number(sessionStorage.getItem(AUTO_KEY) ?? 0) < 60_000) return false;
    sessionStorage.setItem(AUTO_KEY, String(now));
    return true;
  } catch {
    return false; // can't remember it: leave it to the button
  }
}
