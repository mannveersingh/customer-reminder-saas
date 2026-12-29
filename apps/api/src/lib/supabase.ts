import type { Bindings } from "../types";

export type DbError = { code?: string; message?: string; details?: string | null };

// Calls a database function through Supabase's REST API with the service key.
// Works with the new secret key (sb_secret_...) and the legacy service_role JWT.
export async function callFunction<T>(
  env: Bindings,
  name: string,
  args: Record<string, unknown>,
): Promise<{ data: T; error: null } | { data: null; error: DbError }> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: key };
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`; // legacy JWT key

  let res: Response;
  try {
    res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers,
      body: JSON.stringify(args),
    });
  } catch {
    return { data: null, error: { code: "network" } };
  }
  const body = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) return { data: null, error: (body ?? {}) as DbError };
  return { data: body as T, error: null };
}

// The logged-in user behind an "Authorization: Bearer ..." header, checked by Supabase Auth.
// Null if there is no token or it is not valid (any more).
export async function userId(env: Bindings, authorization: string | undefined): Promise<string | null> {
  if (!authorization || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return null;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: authorization },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: unknown };
    return typeof user.id === "string" ? user.id : null;
  } catch {
    return null;
  }
}
