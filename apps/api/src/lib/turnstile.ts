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
  action: string; // the form the token was solved for, e.g. "order"
};

// Checks a Turnstile token with Cloudflare. Fails closed: no secret, no answer, or a token
// solved on another site or for another form means not verified.
export async function verifyTurnstile({ secret, token, ip, hosts, action }: TurnstileCheck) {
  if (!secret) return false;
  const testing = TEST_SECRET.test(secret);
  if (testing && !(hosts.length > 0 && hosts.every((h) => LOCAL_HOSTS.includes(h)))) return false;

  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const data = (await res.json()) as { success?: boolean; hostname?: string; action?: string };
    if (data.success !== true) return false;
    // Test answers always say hostname "example.com" and no action.
    return testing || (hosts.includes(data.hostname ?? "") && data.action === action);
  } catch {
    return false;
  }
}
