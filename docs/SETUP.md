# Setup guide

All services below have free tiers. Never paste real keys into git, chat, or code.

## 1. Accounts

### Supabase
1. Sign up at https://supabase.com and create a new project (free plan). Save the database password in a password manager.
2. Open **Settings > API Keys** (and the **Connect** dialog for the URL). Copy:
   - **Project URL** (used as `SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - **publishable** key `sb_publishable_...` or the legacy **anon** key (used as `VITE_SUPABASE_ANON_KEY`, safe for the browser)
   - **secret** key `sb_secret_...` or the legacy **service_role** key (used as `SUPABASE_SERVICE_ROLE_KEY`, **secret**, Worker only). Supabase retires the legacy keys in early 2027, so prefer the new ones.
3. Run the migrations from **SQL Editor**, in order: `0001_init.sql`, `0002_slug_change_once.sql`, `0003_reminders.sql`, `0004_shop.sql`, `0005_service.sql`, `0006_plans_admin.sql`, `0007_security_fixes.sql`, `0008_email_notifications.sql`, `0009_brand_product.sql`, `0010_staff_links.sql`, `0011_shop_insights.sql`, `0012_shop_domains.sql` (see `supabase/README.md`). `0004` also creates the `product-images` Storage bucket and its rules; `0006` creates the private `plan-payment-proofs` bucket for payment screenshots; `0007` adds the fixes from the security audit (`docs/SECURITY-AUDIT.md`); `0008` adds order emails and the UPI payment check; `0009` adds the shop profile, WhatsApp message templates and online payment through each shop's own Razorpay account; `0010` adds staff logins and the new rules for the shop's link; `0011` adds the shop page's profile, visit counts and reports; `0012` adds shops on their own domain.
4. Auth settings:
   - [URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration): set **Site URL** to `http://localhost:5173` while developing (your Pages URL later). Add `http://localhost:5173/**` to **Redirect URLs**, and later `https://your-pages-domain/**`. Confirmation and password reset emails link back to these.
   - [Email provider](https://supabase.com/dashboard/project/_/auth/providers?provider=Email): set **Minimum password length** to 8, so the server enforces the same rule as the app, and **Password requirements** to **Letters and digits**. Keep **Confirm email** on for real users: it also stops signup from telling strangers which emails have an account. For quick local testing you can turn it off on a test project; signup then logs in straight away.
   - [Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers): keep **Allow anonymous sign-ins** off. The app doesn't use them (and the database refuses a business for them anyway).
   - Emails: the built-in sender only delivers to your Supabase team's email addresses, and only about 2 emails per hour. That is enough to test with your own email. Before real shopkeepers sign up, set up [custom SMTP](https://supabase.com/dashboard/project/_/auth/smtp) with ZeptoMail: the values are in [section 4.5](#45-emails-zoho-zeptomail).
   - [CAPTCHA protection](https://supabase.com/dashboard/project/_/auth/protection): once you have a Turnstile secret key (below), turn it on, choose Turnstile and paste the secret key. Supabase then rejects signup, login and password reset requests without a valid Turnstile token.

### Cloudflare
1. Sign up at https://dash.cloudflare.com.
2. **Workers & Pages**: used for the API (Worker) and the web app (Pages).
3. **Turnstile** (bot check) and the **API token** for GitHub Actions: see [section 4](#4-deploy).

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
| `ALLOWED_ORIGINS` | `apps/api/.dev.vars`, Worker secret | No | Comma-separated, e.g. `https://customer-reminder-saas.pages.dev`. Empty = the API accepts no browser origin, so every shop order fails with "Order could not be sent" |
| `ZEPTOMAIL_API_KEY` | `apps/api/.dev.vars`, Worker secret | **Yes** | Order emails (4.5). Empty = no emails; orders work as before |
| `EMAIL_FROM` | `apps/api/.dev.vars`, Worker secret | No | The sender address: `orders@linkifykart.com`. Its domain must be verified in Zoho CPaaS. The sender name is always `APP_NAME` |
| `PAYMENT_ENCRYPTION_KEY` | `apps/api/.dev.vars`, Worker secret | **Yes** | Encrypts the shops' Razorpay keys (4.11). Empty = shops can't connect Razorpay; UPI ID + UTR works as before |
| `CLOUDFLARE_API_TOKEN` | GitHub environment `production` secret | **Yes** | For the deploy workflow only |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub environment `production` secret | No | For the deploy workflow only |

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

With the test site key, login and signup also send a test token. That's fine while CAPTCHA protection is off in Supabase. Keep test keys out of production: the Worker accepts the test secret only while every address in `ALLOWED_ORIGINS` is `localhost` or `127.0.0.1`. On a real site it refuses every order until the real secret is set. With the real secret, it also checks that the token was solved on one of the `ALLOWED_ORIGINS` sites and for the shop's order form.

### Database tests
`npm test -w supabase` runs every migration and `seed.sql` in an in-memory Postgres (PGlite, no install or account needed) and checks the rules as anon, owners and the Worker: other businesses' data, plan limits, order totals, links, phone numbers, UTRs and Storage. `npm test` at the root runs them too, and so does CI.

### Plan payments and admin
1. Set `VITE_PLATFORM_UPI_ID` in `apps/web/.env.local` to the UPI ID that receives plan payments, then restart `dev:web`.
2. The prices are `PLAN_PRICES` in `apps/web/src/config.ts`, in paise: Lite ₹499 a month or ₹4,999 a year, Pro ₹999 a month or ₹9,999 a year. The landing page, the Plans page, the Terms and the admin's amount check all read them, so change a price only there. The plan cards' feature lines are `PLAN_FEATURES` in `apps/web/src/lib/limits.ts`.
3. Make yourself admin (SQL in `supabase/README.md`, section 2). Log in and open `/admin` (or **Settings > Open admin panel**).
4. A shop pays by UPI and sends the UTR from **Plans**. Check the UTR and the amount in your bank or UPI app (the admin page flags an amount that isn't the plan price), then press **Verify** in `/admin`. The shop's plan switches on for 30 days (monthly) or 365 days (yearly).

### Shop orders: UPI payment check
A UPI QR sends money straight to the shop's account, so the app **can't know** whether it arrived. Nothing is ever marked verified automatically:

1. After ordering, the customer pays with the UPI button, QR or UPI ID and enters the UTR on the same screen. The payment appears under **Payment check karo** at the top of **Orders**, and the owner gets an email. The pay button in the customer's email opens the same screen (`/s/<shop>?order=<order id>`), because Gmail removes `upi://` links.
2. The owner looks for that UTR and amount in their bank or UPI app, then presses **Verify** or **Reject** in **Orders**.
3. Verify records the payment (udhaar stays right). Reject lets the customer enter a UTR again. One UTR can be used for only one order of a business.

Money never passes through LinkifyKart. Next phase: the shop connects its own payment gateway, such as Razorpay, which can verify by itself. Its webhook tells the Worker about each payment, and the Worker would check the webhook's signature and set the order to verified. Until then, the shop checks by hand.

### Landing page and legal pages
- The landing page (`/`), `/privacy` and `/terms` load without Supabase code, so they open fast. The page title, description and link-preview tags are written into `index.html` at build time from `APP_NAME`, `APP_TAGLINE` and `APP_DESCRIPTION` in `apps/web/src/config.ts`.
- The help email shown on the site is `SUPPORT_EMAIL` in `apps/web/src/config.ts`, next to `APP_NAME`. The Worker's copy in `apps/api/src/config.ts` is the reply-to address of the order emails.
- Before launch: replace the placeholder `apps/web/public/favicon.svg`, and have a lawyer read `pages/Privacy.tsx` and `pages/Terms.tsx`.
- Once the domain is final, add `og:image` (a 1200×630 PNG) and `og:url` to `apps/web/index.html` for nicer WhatsApp previews.

## 4. Deploy

How it works once set up:

- **CI** (`.github/workflows/ci.yml`) runs on every push and pull request: `npm ci`, typecheck, tests, and the builds of the web app and the Worker. It needs no secrets.
- **Deploy API** (`.github/workflows/deploy-api.yml`) runs on every push to `main`: it checks the API again, then runs `wrangler deploy` for `apps/api`. Only one deploy runs at a time; a newer push waits.
- **Cloudflare Pages** builds and publishes the web app from `main` by itself (Git integration).

Do 4.1 to 4.6 once, in this order. Each step needs your accounts, so you do it by hand.

### 4.1 Cloudflare API token and GitHub environment
1. Cloudflare, [Account API tokens](https://dash.cloudflare.com/?to=/:account/api-tokens): **Create Token**, template **Edit Cloudflare Workers**. Under **Account Resources** include only your account; under **Zone Resources** choose **All zones from an account** and your account. Create it and copy the token (it is shown only once).
   Tighter option while the Worker runs on `workers.dev`: a **Custom token** with only **Account > Workers Scripts > Edit** for your account and no zone resources. If the deploy then fails with an authentication error, use the template.
2. Your **Account ID** is on the **Workers & Pages** overview page (right side, "Account details").
3. GitHub repo, **Settings > Environments > New environment**, name `production`:
   - **Deployment branches and tags**: **Selected branches and tags**, add `main`.
   - Recommended: **Required reviewers**, add yourself to approve each deploy. Whoever can deploy the Worker can read its Supabase secret key.
   - **Environment secrets**: add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

   Environments are free for public repositories (this one is public). A private repository needs GitHub Pro or Team for them.
4. Push `main`. In the repo's **Actions** tab, **CI** and **Deploy API** should both turn green. The end of the deploy log shows the Worker URL, `https://customer-reminder-api.<your-subdomain>.workers.dev`. Open `/health` on it: it answers `{"ok":true}`.
   If wrangler says the account has no workers.dev subdomain yet, open **Workers & Pages** in the dashboard once to choose one, then **Re-run jobs**.

### 4.2 Cloudflare Pages (web app)
1. **Workers & Pages > Create application**, choose **Pages**, then **Import an existing Git repository** (connect GitHub when asked) and pick this repository.
2. Build settings:

   | Setting | Value |
   | --- | --- |
   | Project name | e.g. `customer-reminder`: the site is then `https://customer-reminder.pages.dev` (Cloudflare adds a suffix if the name is taken) |
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm run build -w apps/web` |
   | Build output directory | `apps/web/dist` |
   | Root directory | leave empty (the repo root, so npm installs all workspaces from the root `package-lock.json`) |

   The Node.js version comes from `.nvmrc` (24), the same as CI.
3. **Environment variables** (Production). All of these end up in the browser, so they are public values:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | the publishable (or legacy anon) key |
   | `VITE_TURNSTILE_SITE_KEY` | the site key from 4.3 (add it after creating the widget) |
   | `VITE_API_URL` | the Worker URL from 4.1, without a trailing slash |
   | `VITE_PLATFORM_UPI_ID` | optional: UPI ID for plan payments |
   | `VITE_DEMO_WHATSAPP_NUMBER` | optional: number for the landing page's WhatsApp demo button |

   Never add `SUPABASE_SERVICE_ROLE_KEY` or `TURNSTILE_SECRET_KEY` to Pages. The build stops with an error if `VITE_SUPABASE_URL` or `VITE_API_URL` is missing, because the security headers are made from them.
4. **Save and Deploy**. After changing a variable, start a new build: **Deployments**, the latest deployment's **...** menu, **Retry deployment**.
5. Optional, to save builds (500 a month on the free plan): **Settings > Build > Build watch paths**, include `apps/web/*`, `package.json`, `package-lock.json` and `.nvmrc`. Under **Branch control**, set preview branches to **None** if you don't want a preview site for every branch (Dependabot makes new branches every week).

What the build adds by itself:

- `apps/web/public/_redirects`: the app's own pages (for example `/dashboard/customers`) are answered with `index.html`, so opening a link or reloading works. Other unknown paths also get the app, which shows its 404 page.
- `pricing.html`, `faq.html`, `signup.html`, `login.html`, `privacy.html`, `terms.html`: copies of `index.html`, each with its own title, description, canonical link and link preview (`apps/web/src/lib/meta.ts`). Also `robots.txt` and `manifest.webmanifest`.
- `_worker.js` (from `apps/web/src/edge/worker.ts`): puts the shop's name, photo and Google data into the HTML of `/s/<link>`, because WhatsApp and Facebook don't run JavaScript, and makes `/sitemap.xml`. It holds only public values. `_routes.json` sends only these addresses to it, so everything else stays free static files. The free plan has 100,000 such requests a day, shared with the order Worker. In the Pages project, **Settings > Runtime > Fail open / closed**, choose **Fail open**: above the limit, shop pages then still open, only without their own preview.
- `sw.js` (from `apps/web/src/sw/sw.js`): the installed app's file cache. It keeps only scripts, styles, icons and the empty app page. Never API answers, orders, customers, login or shop pages. A new version waits until the owner taps "Refresh karo".
- `apps/web/public/_headers`: a Content Security Policy that lets the browser load from and talk to only this site, your Supabase project, your Worker and Cloudflare Turnstile. Shop pages (`/s/*`) may also open Razorpay's payment window. The exact Supabase and Worker addresses are filled in from `VITE_SUPABASE_URL` and `VITE_API_URL` at build time. It also sends `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off camera, microphone and location, and frame protection (`X-Frame-Options: DENY` and `frame-ancestors 'none'`). Files in `/assets/` have a content hash in their names, so phones may cache them for a year.

### 4.3 Turnstile widget
1. Cloudflare, **Turnstile**, **Add widget**.
2. Widget name: e.g. `customer-reminder`. Hostname: `<project>.pages.dev` (this also covers preview sites, which are sub-domains of it).
3. Widget mode **Non-interactive** (no checkbox; customers see nothing while it runs), pre-clearance **No**. Create it. Managed works too: its box then appears at the bottom of the page when Cloudflare wants a tap.
4. **Site key** (public): Pages variable `VITE_TURNSTILE_SITE_KEY`, then retry the Pages deployment.
5. **Secret key**: the Worker secret `TURNSTILE_SECRET_KEY` (4.4), and Supabase [CAPTCHA protection](https://supabase.com/dashboard/project/_/auth/protection) (turn it on, provider Turnstile, paste the secret).

### 4.4 Worker secrets
Run these from `apps/api` on your computer, after `npx wrangler login` (opens the browser once):

```bash
cd apps/api
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put ALLOWED_ORIGINS
```

Each command asks for the value. Paste it at the prompt, never on the command line (it would stay in your shell history).

- `SUPABASE_URL`: the project URL. `SUPABASE_SERVICE_ROLE_KEY`: the `sb_secret_...` key. `TURNSTILE_SECRET_KEY`: from 4.3.
- `ALLOWED_ORIGINS`: `https://<project>.pages.dev` (for this repo: `https://customer-reminder-saas.pages.dev`). Separate several with commas. Until it is set, the API accepts no browser origin and every shop order fails with "Order could not be sent".
- Store all four as **secrets**: these commands, or the dashboard with type **Secret**. A plain-text dashboard variable is deleted by the next deploy from GitHub, because `wrangler.toml` lists no variables.
- Check the CORS answer for your site (it must include `access-control-allow-origin`):
  ```bash
  curl -si -X OPTIONS https://customer-reminder-api.<your-subdomain>.workers.dev/public/orders \
    -H "Origin: https://<project>.pages.dev" -H "Access-Control-Request-Method: POST" \
    -H "Access-Control-Request-Headers: content-type" | grep -i access-control-allow-origin
  ```
  No line back means `ALLOWED_ORIGINS` doesn't list that address. The Worker's logs then show `cors_refused` with `allowed: 0` when the setting is empty.
- Secrets apply at once; no redeploy is needed. Deploys from GitHub keep them. `npx wrangler secret list` shows the names, never the values.

### 4.5 Emails (Zoho ZeptoMail)
Order emails go from the Worker through ZeptoMail (now part of Zoho CPaaS), India data centre.

1. In the Zoho CPaaS console, add the domain `linkifykart.com` and create the DNS records it shows (in Cloudflare DNS). Wait until the domain shows as **verified**.
2. Open the Agent (mail agent) that the domain belongs to and copy its **API key** (Send Mail token) and its **SMTP password**. Both are secrets.
3. Run `supabase/migrations/0008_email_notifications.sql` in the Supabase SQL editor **before** deploying this version, if you haven't yet.
4. From `apps/api`, set the two secrets (each command asks for the value):
   ```bash
   npx wrangler secret put ZEPTOMAIL_API_KEY
   npx wrangler secret put EMAIL_FROM
   ```
   `EMAIL_FROM` is `orders@linkifykart.com`. If either is missing, no emails are sent and orders work as usual.
5. Login emails (confirm email, reset password) are sent by Supabase, not by the Worker. In [custom SMTP](https://supabase.com/dashboard/project/_/auth/smtp), turn it on and enter:

   | Setting | Value |
   | --- | --- |
   | Sender email | `noreply@linkifykart.com` |
   | Sender name | `LinkifyKart` |
   | Host | `smtp.zeptomail.in` |
   | Port | `465` |
   | Username | `emailapikey` |
   | Password | the ZeptoMail SMTP password |

   The password is stored only in Supabase. Then check the [rate limit](https://supabase.com/dashboard/project/_/auth/rate-limits) for emails, and test with "Forgot password".

| Email | To | When |
| --- | --- | --- |
| Naya order | Owner's login email | An order is placed |
| Order mil gaya | Customer, if they gave an email | An order is placed |
| Payment check karo | Owner | The customer sends a UTR |
| Payment mil gaya | Customer | The owner presses Verify |
| Confirmed / delivered / cancelled | Customer | The owner changes the status (each once per order) |

**Test it end to end:** place an order on `/s/<your-link>` with your own second email address, enter any 12-digit UTR, then press Verify in **Orders** and change the status. Check both inboxes, and Spam. In the SQL editor, `select kind, recipient_masked, status, created_at from public.notification_log order by created_at desc limit 20;` shows what happened. For the reason of a `failed` email, run `npx wrangler tail customer-reminder-api` and try again: `http_401` or `http_403` usually means a wrong key, `http_400` usually a sender domain that isn't verified. `email_not_configured` means a secret is missing.

**Limits:** 200 emails a day per business and 290 for all businesses together (`apps/api/src/lib/notify.ts`), so a flood of orders can't use up the ZeptoMail credits. Above that, emails are skipped and logged, and orders still work. ZeptoMail is prepaid: check your credits and any daily limit in the Zoho console (new accounts may have a low one until Zoho has reviewed them). Supabase's login emails use the same credits but are not counted in the 290.

### 4.6 Supabase Auth URLs
In [URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration):
- **Site URL**: `https://<project>.pages.dev`
- **Redirect URLs**: add `https://<project>.pages.dev/**`. Remove `http://localhost:5173/**` from the live project; develop against a second free project instead.

Confirmation and password-reset emails link back to these addresses.

### 4.7 Protect `main`
GitHub repo, **Settings > Rules > Rulesets > New ruleset > New branch ruleset**:
- Name `main`, enforcement **Active**, target branches **Include default branch**.
- Turn on **Restrict deletions** and **Block force pushes**.
- Turn on **Require a pull request before merging** (0 required approvals is fine while you work alone).
- Turn on **Require status checks to pass**, then **Add checks** and pick `Typecheck, test and build` (it shows up after CI has run once). Also tick **Require branches to be up to date before merging**.
- **Create**.

After this, a direct `git push` to `main` is refused: push a branch, open a pull request, and merge it when CI is green. The merge deploys the Worker and the Pages site. Rulesets are free for public repositories; the older **Settings > Branches > Add branch protection rule** with the same options works too.

### 4.8 Dependabot
`.github/dependabot.yml` opens update pull requests every Monday morning (India time) for npm packages and for the GitHub Actions used in the workflows. Minor and patch npm updates come as one pull request, and a new release waits 7 days before it is offered. CI runs on each one: merge it when it is green. Also, in the repo **Settings** under **Code security** (called **Advanced Security** on some accounts), turn on **Dependabot alerts** and **Dependabot security updates** (free).

### 4.9 Check that it's live
1. **Actions** tab: CI green on your push, Deploy API green on `main`.
2. `https://customer-reminder-api.<your-subdomain>.workers.dev/health` answers `{"ok":true}`.
3. `https://<project>.pages.dev` shows the landing page. Sign up, log in, add a product, then open `/s/<your-link>` on your phone and place a test order.
4. Headers: `curl -sI https://<project>.pages.dev/dashboard` shows `content-security-policy` with your Supabase and Worker addresses.

### 4.10 Custom domain (later)
The live domain is `linkifykart.com`. To move to another one (say `example.in`):
1. Add the domain to Cloudflare (free plan) and change the nameservers at your registrar.
2. Pages project, **Custom domains > Set up a custom domain**: `app.example.in` (or the bare domain). Cloudflare adds the DNS record.
3. Worker, **Settings > Domains & Routes > Add > Custom domain**: `api.example.in`.
4. Pages variable `VITE_API_URL` = `https://api.example.in`, then retry the Pages deployment. The CSP follows on its own.
5. Worker secret `ALLOWED_ORIGINS` = `https://app.example.in,https://<project>.pages.dev` (`npx wrangler secret put ALLOWED_ORIGINS`). Remove the pages.dev address once the new domain works.
6. Supabase **Site URL** = `https://app.example.in`, and add `https://app.example.in/**` to **Redirect URLs**.
7. Turnstile widget, **Settings > Hostname Management**: add `app.example.in`.
8. `apps/web/index.html`: add `og:url` and `og:image`. For a new help address, change `SUPPORT_EMAIL` in both `config.ts` files.

**Database**: run each file in `supabase/migrations/` in the Supabase SQL editor, in order (section 1). Migrations are not run by CI or the deploy.
6. Change `SITE_URL` in `apps/web/src/config.ts`: canonical links, link previews and the sitemap use it.

### 4.11 Online payment for shops (Razorpay)
Each shop connects its **own** Razorpay account in **Settings > Payment connect karo**. The money goes from the customer to Razorpay to the shop's bank; it never passes through us.

1. Run `supabase/migrations/0009_brand_product.sql` in the SQL editor **before** deploying this version.
2. Make a key and store it as a Worker secret. Keep a copy in your password manager:
   ```bash
   openssl rand -base64 32
   cd apps/api
   npx wrangler secret put PAYMENT_ENCRYPTION_KEY
   ```
   Never change it later: the shops' saved keys could then not be read, and every shop would have to connect again. Without it, the page says that online payment isn't available yet, and shops use UPI ID + UTR.
3. Try it with a shop of your own and Razorpay **Test Mode** keys (`rzp_test_...`). The page is then marked "Test mode — asli paisa nahi aayega", customers still see the UPI ID first, and a test payment never marks an order paid. Then connect with Live Mode keys and pay one small order for real.

How it works:

- The shop's Key Secret and webhook secret are stored encrypted (AES-GCM, `apps/api/src/lib/secretBox.ts`). The Key Secret never comes back to the browser. The webhook secret, which we make, is shown once. Neither is logged. Connecting and disconnecting are written to `audit_log`.
- An order becomes paid only on Razorpay's own word: a webhook with a correct signature, or the Worker asking Razorpay for the order's payments. The browser is never believed. The Razorpay order id and the amount in paise must match, and the same payment counts once.
- Shops set up the webhook themselves (the page shows each value with a copy button): events `payment.captured` and `order.paid`, address `https://<worker>/webhooks/razorpay/<id>`. If the Worker's address changes (4.10), each shop must paste the new one.
- Refunds are made in the shop's Razorpay dashboard. They don't change the order here.

### 4.12 Staff, visit counts and reports
1. Run `supabase/migrations/0010_staff_links.sql` and then `0011_shop_insights.sql` in the SQL editor **before** deploying this version. The app needs both.
2. Deploy the Worker. `wrangler.toml` has a daily job (`crons`, 21:00 UTC = 2:30 at night in India): it adds up yesterday's visits, deletes single visits after 90 days, and clears old invites. In the Cloudflare dashboard it is under the Worker's **Settings > Triggers**.
3. Staff invites are emailed through ZeptoMail (4.5). Without it, or if the email fails, the owner gets the link on screen and can send it on WhatsApp. An invited person signs up or logs in with **the invited email address**, so confirming email addresses must stay on in Supabase.
4. Staff limits per plan (Free 0, Lite 2, Pro 5) are in `private.staff_limit()` and `apps/web/src/lib/limits.ts`. Change both together.
5. A shop can change its link once in 30 days. To allow one more: `/admin` > **Allow link change**.

### 4.13 Link previews and Google
- Check a preview after a shop adds its photo: `curl -s -A "WhatsApp/2.24" https://linkifykart.com/s/<your-link> | grep og:`. WhatsApp and Facebook remember an old preview for some days; Facebook's [Sharing Debugger](https://developers.facebook.com/tools/debug/) fetches it again.
- Add the site in [Google Search Console](https://search.google.com/search-console) and submit `https://linkifykart.com/sitemap.xml`. It lists the main pages and open-to-search shops. A shop can turn this off with "Google par dikhao" in its profile.

### 4.14 Shops on their own domain (Pro)
A Pro shop's page opens on its own address, such as `www.rameshkirana.com`, through [Cloudflare for SaaS](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/). Until all of this is done, **Settings > Apna domain** is not in the menu, and `/dashboard/settings/domain` says that it isn't available yet. The rest of the app doesn't need it.

**Cost and limits**: the free plan includes 100 shop domains; each one more is $0.10 a month. The database stops at 95, so nothing is ever charged by surprise (`domain_may_start()` in `0012`). Every page view and file of a shop domain is a Worker request, and the free 100,000 a day are shared with the order API. Watch **Workers & Pages > your Worker > Metrics** when many shops use this.

1. **Database**: run `supabase/migrations/0012_shop_domains.sql` in the SQL editor. From then on, pages of Pro shops don't show our name.
2. **DNS** of `linkifykart.com`, two records, both **Proxied** (orange cloud):
   - Type `AAAA`, name `shops-origin`, address `100::` (an address that leads nowhere: the Worker answers).
   - Type `CNAME`, name `*.shops`, target `shops-origin.linkifykart.com`.
3. **Workers Routes** of the zone `linkifykart.com`, in this order. The first two keep our own site away from the Worker:
   - `linkifykart.com/*`, Worker **None**
   - `*.linkifykart.com/*`, Worker **None**
   - `*/*`, Worker `customer-reminder-api`

   Open https://linkifykart.com and log in once: everything must work as before. If not, delete the `*/*` route.
4. **SSL/TLS > Custom Hostnames**: enable Cloudflare for SaaS, and add the fallback origin `shops-origin.linkifykart.com`. Wait until it is **Active**.
5. **API token**: **My Profile > API Tokens > Create Token > Custom token**. One permission: **Zone > SSL and Certificates > Edit**. Zone resources: **Include > Specific zone > linkifykart.com**. The **Zone ID** is on the zone's overview page. Store both as Worker secrets:
   ```bash
   cd apps/api
   npx wrangler secret put CLOUDFLARE_DOMAINS_TOKEN
   npx wrangler secret put CLOUDFLARE_ZONE_ID
   ```
6. **Try it** with a domain of your own on a Pro shop at `/dashboard/settings/domain`: connect it, open the page on a phone, place one order.
7. Then set `OWN_DOMAINS_LIVE = true` in `apps/web/src/config.ts` and deploy. The menu and the Pro plan's card now show it.

How it works:

- Each shop gets a secret CNAME target, `<20 characters>.shops.linkifykart.com`. Only someone who controls the domain can point it there, so the one record both proves the domain and sends the visitors. The Worker checks it in DNS **before** it creates anything at Cloudflare. A domain that was only typed in blocks nobody else.
- The Worker (`apps/api/src/shopDomains.ts`) answers a shop's domain with that shop's page, its files and the public order API under `/api/public/`. Login, dashboard and the owner's API don't exist there.
- Turnstile knows only `linkifykart.com`, so on a shop's domain the check runs in a small frame from our site (`/security-check`). The browser shows that frame only inside that one domain. The server verifies every token as always.
- When the Pro plan ends, the domain sends visitors to the shop's link with us, and our name is back. When it is renewed, the domain works again.
- If a shop removes its DNS record, its links go back to `linkifykart.com/s/...` only once the owner presses "Domain check karo". Nothing checks domains at night.
- The files of the app come from `PAGES_URL` in `apps/api/src/config.ts`. Change it if the Pages project gets another name.
