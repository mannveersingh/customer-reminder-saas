# Setup guide

All services below have free tiers. Never paste real keys into git, chat, or code.

## 1. Accounts

### Supabase
1. Sign up at https://supabase.com and create a new project (free plan). Save the database password in a password manager.
2. Open **Settings > API Keys** (and the **Connect** dialog for the URL). Copy:
   - **Project URL** (used as `SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - **publishable** key `sb_publishable_...` or the legacy **anon** key (used as `VITE_SUPABASE_ANON_KEY`, safe for the browser)
   - **secret** key `sb_secret_...` or the legacy **service_role** key (used as `SUPABASE_SERVICE_ROLE_KEY`, **secret**, Worker only). Supabase retires the legacy keys in early 2027, so prefer the new ones.
3. Run the migrations from **SQL Editor**, in order: `0001_init.sql`, `0002_slug_change_once.sql`, `0003_reminders.sql`, `0004_shop.sql`, `0005_service.sql`, `0006_plans_admin.sql` (see `supabase/README.md`). `0004` also creates the `product-images` Storage bucket and its rules; `0006` creates the private `plan-payment-proofs` bucket for payment screenshots.
4. Auth settings:
   - [URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration): set **Site URL** to `http://localhost:5173` while developing (your Pages URL later). Add `http://localhost:5173/**` to **Redirect URLs**, and later `https://your-pages-domain/**`. Confirmation and password reset emails link back to these.
   - [Email provider](https://supabase.com/dashboard/project/_/auth/providers?provider=Email): set **Minimum password length** to 8, so the server enforces the same rule as the app. Keep **Confirm email** on for real users. For quick local testing you can turn it off; signup then logs in straight away.
   - Emails: the built-in sender only delivers to your Supabase team's email addresses, and only about 2 emails per hour. That is enough to test with your own email. Before real shopkeepers sign up, set up [custom SMTP](https://supabase.com/dashboard/project/_/auth/smtp). Resend and Brevo have free tiers.
   - [CAPTCHA protection](https://supabase.com/dashboard/project/_/auth/protection): once you have a Turnstile secret key (below), turn it on, choose Turnstile and paste the secret key. Supabase then rejects signup, login and password reset requests without a valid Turnstile token.

### Cloudflare
1. Sign up at https://dash.cloudflare.com.
2. **Workers & Pages**: used for the API (Worker) and the web app (Pages).
3. **Turnstile**: add a widget for your Pages domain. The **site key** is public and goes in `VITE_TURNSTILE_SITE_KEY`. The **secret key** goes in the Supabase CAPTCHA setting above and in the Worker secret `TURNSTILE_SECRET_KEY` (for public orders later).
4. Create an **API token** (template "Edit Cloudflare Workers") and note your **Account ID**. These are for GitHub Actions deploy.

Supabase checks CAPTCHA for the whole project. With `VITE_TURNSTILE_SITE_KEY` empty, local signup and login work only while CAPTCHA protection is off. After you turn it on, either put the real site key in `apps/web/.env.local` and add `localhost` to the widget's hostnames, or use a second free Supabase project for development.

### GitHub
Repo: https://github.com/mannveersingh/customer-reminder-saas

## 2. Environment variables

| Name | Where | Secret? | Notes |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | `apps/web/.env.local`, Pages variable | No | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `apps/web/.env.local`, Pages variable | No | Anon key only |
| `VITE_TURNSTILE_SITE_KEY` | `apps/web/.env.local`, Pages variable | No | Empty = dev-mode notice for login/signup. Shop orders always need a token: locally use the test key `1x00000000000000000000AA` |
| `VITE_API_URL` | `apps/web/.env.local`, Pages variable | No | The Worker's URL. Locally `http://localhost:8787` |
| `VITE_PLATFORM_UPI_ID` | `apps/web/.env.local`, Pages variable | No | Your UPI ID where shops pay for Lite/Pro, shown on the Plans page. Empty = plan payments off (the page says to contact support) |
| `VITE_DEMO_WHATSAPP_NUMBER` | `apps/web/.env.local`, Pages variable | No | 10-digit mobile for the "WhatsApp par demo dekho" button on the landing page. Empty = button hidden |
| `SUPABASE_URL` | `apps/api/.dev.vars`, Worker secret | No | Same project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `apps/api/.dev.vars`, Worker secret | **Yes** | Never in frontend or git |
| `TURNSTILE_SECRET_KEY` | `apps/api/.dev.vars`, Worker secret, Supabase CAPTCHA setting | **Yes** | Never in frontend or git. Locally the test secret `1x0000000000000000000000000000000AA` |
| `ALLOWED_ORIGINS` | `apps/api/.dev.vars`, `wrangler.toml` `[vars]` | No | Comma-separated, e.g. `http://localhost:5173,https://your-pages-url` |

Templates: `apps/web/.env.example` and `apps/api/.dev.vars.example`. Copy them and fill in:

```bash
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Both copies are git-ignored. The web app needs a real Supabase URL and anon key; with placeholders it shows a "Setup needed" message.

## 3. Local development

```bash
npm install          # once, from the repo root
npm run dev:api      # API at http://localhost:8787  (check /health)
npm run dev:web      # Web at http://localhost:5173
npm run typecheck
npm run build
npm test
```

Run `dev:api` and `dev:web` in two separate terminals. Restart `dev:web` after changing `.env.local`.

### Testing shop orders locally
Orders go browser → Worker → Supabase, and the Worker always checks Turnstile. Use Cloudflare's test keys, which always pass:

- `apps/web/.env.local`: `VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA` and `VITE_API_URL=http://localhost:8787`
- `apps/api/.dev.vars`: your `SUPABASE_URL`, your secret key, `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`, `ALLOWED_ORIGINS=http://localhost:5173`

With the test site key, login and signup also send a test token. That's fine while CAPTCHA protection is off in Supabase. Keep test keys out of production.

### Plan payments and admin
1. Set `VITE_PLATFORM_UPI_ID` in `apps/web/.env.local` to the UPI ID that receives plan payments, then restart `dev:web`.
2. The prices in `PLAN_PRICES` (`apps/web/src/config.ts`, in paise) are **placeholders**. Set your real prices before launch.
3. Make yourself admin (SQL in `supabase/README.md`, section 2). Log in and open `/admin` (or **Settings > Open admin panel**).
4. A shop pays by UPI and sends the UTR from **Plans**. Check the UTR and the amount in your bank or UPI app (the admin page flags an amount that isn't the plan price), then press **Verify** in `/admin`. The shop's plan switches on for 30 days (monthly) or 365 days (yearly).

### Landing page and legal pages
- The landing page (`/`), `/privacy` and `/terms` load without Supabase code, so they open fast. The page title, description and link-preview tags are written into `index.html` at build time from `APP_NAME`, `APP_TAGLINE` and `APP_DESCRIPTION` in `apps/web/src/config.ts`.
- Before launch: set `CONTACT_EMAIL` in `apps/web/src/config.ts` (now `support@example.com`), replace the placeholder `apps/web/public/favicon.svg`, and have a lawyer read `pages/Privacy.tsx` and `pages/Terms.tsx`.
- Once the domain is final, add `og:image` (a 1200×630 PNG) and `og:url` to `apps/web/index.html` for nicer WhatsApp previews.

## 4. Deploy overview

- **Web**: connect the GitHub repo to Cloudflare Pages. Root directory `apps/web`, build command `npm run build`, output `dist`. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`, `VITE_API_URL` (the Worker's `https://…workers.dev` URL), `VITE_PLATFORM_UPI_ID` and `VITE_DEMO_WHATSAPP_NUMBER` as Pages variables. A production build without the Turnstile key turns the login and signup forms off. Security headers come from `apps/web/public/_headers`. Then add the Pages URL to Supabase **URL Configuration** and turn on **CAPTCHA protection**.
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
