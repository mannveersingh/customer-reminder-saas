import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

// recovery: this tab was logged in by a password reset link. Only then may /reset-password
// set a new password without the old one, so a phone left logged in can't be taken over.
type AuthState = { session: Session | null; loading: boolean; recovery: boolean };

const AuthContext = createContext<AuthState>({ session: null, loading: true, recovery: false });

// Listening from the start, so the reset link's event can't come before React listens.
let openedFromResetLink = false;
supabase.auth.onAuthStateChange((event) => {
  if (event === "PASSWORD_RECOVERY") openedFromResetLink = true;
  if (event === "SIGNED_OUT") openedFromResetLink = false;
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, loading: true, recovery: false });

  useEffect(() => {
    // Fires once with the saved session (or the one from an email link), then on every change.
    // Only set state here: calling other Supabase methods inside this callback can deadlock.
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setState({ session, loading: false, recovery: openedFromResetLink || event === "PASSWORD_RECOVERY" });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

// Signs out this device only. Other phones logged in to the same account stay logged in.
export function logout() {
  return supabase.auth.signOut({ scope: "local" });
}
