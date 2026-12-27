# Setup guide

All services below have free tiers. Never paste real keys into git, chat, or code.

## 1. Accounts

### Supabase
1. Sign up at https://supabase.com and create a new project (free plan). Save the database password in a password manager.
2. Open **Project Settings > API**. Copy:
   - **Project URL** (used as `SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - **anon public** key (used as `VITE_SUPABASE_ANON_KEY`, safe for the browser)
   - **service_role** key (used as `SUPABASE_SERVICE_ROLE_KEY`, **secret**, Worker only)
3. Run migrations later from **SQL Editor** (see `supabase/migrations/README.md`).

### Cloudflare
1. Sign up at https://dash.cloudflare.com.
2. **Workers & Pages**: used for the API (Worker) and the web app (Pages).
3. **Turnstile**: add a site, copy the **site key** (public) and **secret key** (secret, Worker only).
4. Create an **API token** (template "Edit Cloudflare Workers") and note your **Account ID**. These are for GitHub Actions deploy.

### GitHub
Repo: https://github.com/mannveersingh/customer-reminder-saas

## 2. Environment variables

| Name | Where | Secret? | Notes |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | `apps/web/.env.local` | No | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `apps/web/.env.local` | No | Anon key only |
| `SUPABASE_URL` | `apps/api/.dev.vars`, Worker secret | No | Same project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `apps/api/.dev.vars`, Worker secret | **Yes** | Never in frontend or git |
| `TURNSTILE_SECRET_KEY` | `apps/api/.dev.vars`, Worker secret | **Yes** | Never in frontend or git |
| `ALLOWED_ORIGINS` | `apps/api/.dev.vars`, `wrangler.toml` `[vars]` | No | Comma-separated, e.g. `http://localhost:5173,https://your-pages-url` |

Templates: `apps/web/.env.example` and `apps/api/.dev.vars.example`. Copy them and fill in:

```bash
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Both copies are git-ignored.

## 3. Local development

```bash
npm install          # once, from the repo root
npm run dev:api      # API at http://localhost:8787  (check /health)
npm run dev:web      # Web at http://localhost:5173
npm run typecheck
npm run build
npm test
```

Run `dev:api` and `dev:web` in two separate terminals.

## 4. Deploy overview

- **Web**: connect the GitHub repo to Cloudflare Pages. Root directory `apps/web`, build command `npm run build`, output `dist`. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as Pages variables. Security headers come from `apps/web/public/_headers`.
- **API**: a GitHub Actions workflow will run `wrangler deploy` for `apps/api` (not added yet). Set Worker secrets with:
  ```bash
  cd apps/api
  npx wrangler secret put SUPABASE_URL
  npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
  npx wrangler secret put TURNSTILE_SECRET_KEY
  ```
  Then set `ALLOWED_ORIGINS` in `apps/api/wrangler.toml` to your Pages URL.
- **GitHub secrets** (for the deploy workflow): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
- **Database**: run each file in `supabase/migrations/` in the Supabase SQL editor, in order.
