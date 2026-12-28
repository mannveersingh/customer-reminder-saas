// True when this browser has a saved login. supabase-js keeps it in localStorage as
// "sb-<project>-auth-token". It is only a hint for the landing page, which loads no Supabase
// code: the dashboard checks the session properly and sends an old one to /login.
export function hasSavedSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) ?? "";
      if (key.startsWith("sb-") && key.endsWith("-auth-token")) return true;
    }
  } catch {
    // Storage blocked (private mode on some phones): treat as logged out.
  }
  return false;
}
