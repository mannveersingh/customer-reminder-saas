import type { Bindings } from "../types";

// Shops' payment keys are saved encrypted: AES-256-GCM with PAYMENT_ENCRYPTION_KEY, a secret
// that only the Worker has. A copy of the database alone is useless for payments.
// `context` (which secret of which shop) is bound to the text, so an encrypted value that is
// moved to another shop or field can't be opened.

const VERSION = "v1";

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const fromBase64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function keyBytes(env: Bindings): Uint8Array<ArrayBuffer> | null {
  try {
    const bytes = fromBase64((env.PAYMENT_ENCRYPTION_KEY ?? "").trim());
    return bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

// False when the key is missing or isn't 32 bytes in base64: online payments are then off.
export const canEncrypt = (env: Bindings) => keyBytes(env) !== null;

async function key(env: Bindings) {
  const bytes = keyBytes(env);
  if (!bytes) throw new Error("PAYMENT_ENCRYPTION_KEY is not set");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(env: Bindings, text: string, context: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(context);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData }, await key(env), new TextEncoder().encode(text));
  return `${VERSION}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(data))}`;
}

// Null if it can't be opened: another key, another context, or changed text.
export async function decryptSecret(env: Bindings, box: string, context: string): Promise<string | null> {
  try {
    const [version, iv, data] = box.split(".");
    if (version !== VERSION) return null;
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(iv), additionalData: new TextEncoder().encode(context) },
      await key(env),
      fromBase64(data),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export const keySecretContext = (businessId: string) => `razorpay:key_secret:${businessId}`;
export const webhookSecretContext = (businessId: string) => `razorpay:webhook_secret:${businessId}`;

// A new random secret for the shop to paste into Razorpay.
export const newSecret = () => toBase64Url(crypto.getRandomValues(new Uint8Array(24)));

// Is `signature` (hex) the HMAC-SHA256 of `body`? crypto.subtle.verify compares in constant time.
export async function validSignature(secret: string, body: string, signature: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false;
  const hmac = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", hmac, bytes, new TextEncoder().encode(body));
}
