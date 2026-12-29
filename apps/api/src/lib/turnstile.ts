// Cloudflare's test secrets (always pass, always fail, token already used). The pass one
// accepts a public dummy token that anyone can send, so test secrets only work while every
// allowed site is on this computer.
const TEST_SECRET = /^[123]x0+AA$/;
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export type TurnstileCheck = {
  secret: string | undefined;
  token: string;
  ip: string | undefined;
  hosts: string[]; // where the widget may be solved: the ALLOWED_ORIGINS hosts
};

// Verified, or why not. `codes` are Cloudflare's error codes (e.g. "invalid-input-response",
// "timeout-or-duplicate") or one of ours: "missing-secret", "test-secret-on-live-site",
// "siteverify-unreachable", "hostname-mismatch". They hold no token or secret, so they are
// safe to log.
export type TurnstileResult = { ok: true } | { ok: false; codes: string[] };

// Checks a Turnstile token with Cloudflare. Fails closed: no secret, no answer, or a token
// solved on another site means not verified.
export async function verifyTurnstile({ secret, token, ip, hosts }: TurnstileCheck): Promise<TurnstileResult> {
  if (!secret) return { ok: false, codes: ["missing-secret"] };
  const testing = TEST_SECRET.test(secret);
  if (testing && !(hosts.length > 0 && hosts.every((h) => LOCAL_HOSTS.includes(h)))) {
    return { ok: false, codes: ["test-secret-on-live-site"] };
  }

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  let data: { success?: boolean; hostname?: string; "error-codes"?: unknown };
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    data = (await res.json()) as typeof data;
  } catch {
    return { ok: false, codes: ["siteverify-unreachable"] };
  }
  if (data.success !== true) return { ok: false, codes: errorCodes(data["error-codes"]) };
  // Test answers always say hostname "example.com".
  if (!testing && !hosts.includes(data.hostname ?? "")) return { ok: false, codes: ["hostname-mismatch"] };
  return { ok: true };
}

// Cloudflare's codes are short lower-case words; anything else is dropped.
function errorCodes(value: unknown): string[] {
  const codes = Array.isArray(value) ? value.filter((c): c is string => typeof c === "string" && /^[a-z0-9-]{1,50}$/.test(c)) : [];
  return codes.length > 0 ? codes.slice(0, 5) : ["no-error-code"];
}
