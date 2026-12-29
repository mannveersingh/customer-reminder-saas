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
};

export type AppEnv = { Bindings: Bindings };
