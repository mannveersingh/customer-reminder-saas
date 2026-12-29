import { API_URL } from "./shop";
import { supabase } from "./supabase";

// The dashboard's own calls to our Worker, with the login token.
export async function ownerApi<T>(path: string, body?: unknown): Promise<{ data: T; error: null } | { data: null; error: string }> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { data: null, error: "Dobara login karo." };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(`${API_URL}/owner${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok || !json) return { data: null, error: json?.error ?? "Kuch gadbad hui. Phir try karo." };
    return { data: json, error: null };
  } catch {
    return { data: null, error: "Server tak nahi pahunche. Internet check karo aur phir try karo." };
  } finally {
    clearTimeout(timer);
  }
}
