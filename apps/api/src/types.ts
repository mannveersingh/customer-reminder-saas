// Bindings from wrangler.toml [vars], .dev.vars and Worker secrets.
export type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  ALLOWED_ORIGINS: string; // comma-separated list
  // Order emails (lib/email.ts). Optional: without both, no emails are sent.
  ZEPTOMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  // Encrypts the shops' Razorpay keys (lib/secretBox.ts): 32 random bytes in base64.
  // Optional: without it, shops can't connect Razorpay and UPI + UTR is used.
  PAYMENT_ENCRYPTION_KEY?: string;
  // Shops on their own domain (lib/domains.ts, docs/SETUP.md 4.14). Optional: without both, "Apna
  // domain" says that it isn't available yet. The token may only change certificates of our zone.
  CLOUDFLARE_DOMAINS_TOKEN?: string;
  CLOUDFLARE_ZONE_ID?: string;
};

export type AppEnv = { Bindings: Bindings };
