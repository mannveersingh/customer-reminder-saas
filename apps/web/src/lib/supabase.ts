import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL ?? "";
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

// False until apps/web/.env.local has real values. main.tsx then shows a setup message.
export const supabaseConfigured = /^https?:\/\/\S+$/.test(url) && anonKey !== "";

// Anon key only. The service_role key must never be used in the frontend.
// The localhost fallback only lets this file load when the env is missing; it is never called.
export const supabase = createClient(
  supabaseConfigured ? url : "http://localhost",
  supabaseConfigured ? anonKey : "missing",
);
