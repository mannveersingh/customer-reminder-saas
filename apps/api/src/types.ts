// Bindings from wrangler.toml [vars], .dev.vars and Worker secrets.
export type Bindings = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TURNSTILE_SECRET_KEY: string;
  ALLOWED_ORIGINS: string; // comma-separated list
};

export type AppEnv = { Bindings: Bindings };
