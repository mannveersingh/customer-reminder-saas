# Security and quality audit

- **Date:** 28 December 2026
- **Code reviewed:** commit `83864f8` (before the fixes). The fixes are in the commit "fix: security audit fixes".
- **Scope:** all SQL in `supabase/` (RLS, grants, functions, triggers, Storage policies), the order API Worker (`apps/api`), the web app (`apps/web`), the CI and deploy workflows, `.gitignore` and the setup docs.
- **Method:** two independent read-only reviews, one of the database and one of the Worker and web app, written as an attacker would work: other tenants' data, anon access, raising one's own plan or role, abusing the public order API, uploads and the free-tier quotas. The fixes were then tested on a local copy of the stack: Postgres with Supabase's roles and both sets of Supabase default grants, PostgREST, the Worker under `wrangler dev`, the web app in a real browser, and Cloudflare's Turnstile test keys. Nothing was run against the live Supabase project or Cloudflare account.

## Result

| Severity | Found | Fixed | Partly fixed | Accepted or a manual setting |
| --- | --- | --- | --- | --- |
| High | 1 | 1 | 0 | 0 |
| Medium | 5 | 5 | 0 | 0 |
| Low | 11 | 5 | 1 | 5 |
| Info | 19 | 10 | 0 | 9 |

**Open High: 0. Open Medium: 0.** Every High and Medium finding is fixed in code and covered by an automated test. The partly fixed and accepted items are explained in their rows, and the settings that only you can change are in [Manual steps](#manual-steps).

Tenant isolation already held before the audit. Neither review found a way for one business to read or change another business's rows through any table, view, function, trigger, foreign key or upsert. Neither found a way for anon to read customers, orders or payments, or for an owner to change their own plan, plan end date or role. The real problems were elsewhere: one free account could exhaust the shared free-tier quotas, a public view listed every business's WhatsApp number and UPI ID, and a few abuse paths around links, spam orders and payment references.

## Findings

Status: **Fixed** = fixed in code and tested. **Partly fixed** = the main risk is fixed, a smaller part remains as described. **Accepted** = left as is on purpose, with the reason. **Setting** = needs a change in a dashboard (see [Manual steps](#manual-steps)).

### High

| ID | Finding | Status |
| --- | --- | --- |
| SEC-01 | One free account could fill the shared database or Storage and stop every shop | Fixed |

**SEC-01.** All businesses share one Supabase Free project: a 500 MB database quota, a 2 GB disk that turns read-only at 95%, and 1 GB of Storage. Owners could insert unlimited reminders, machines, jobs and payments through the REST API (only customers, products and orders had limits), write a multi-megabyte `items` array into their orders, create any number of businesses to multiply the limits, and upload any number of 5 MB files. Scripted requests from one free account, likely within an hour, could put every shop into read-only mode.

Fix (`0007_security_fixes.sql`):
- One business per account (unique index on `owner_id`).
- Free-plan ceilings, also for expired plans: 10000 reminders, 500 machines, 2000 jobs, 5000 payments. These are far above what a 50-customer business needs, and paid plans have none.
- Owners can no longer add, edit or delete orders. They change only `status` and `payment_status`, and orders come only from the shop page through the Worker.
- Storage limits: files up to 512 KB, the app's own file names only, and per-business file caps (SEC-06).

Measured worst case for one free account, with every text field at its maximum length in characters that don't compress: about 26 MB of database rows and 35 MB of files. Before the fix, there was no limit.

Remaining risk: many free accounts together can still add up. About 19 would reach the database quota and about 29 the Storage quota, and each needs its own confirmed email and Turnstile check. Watch **Reports** and **Usage** in the Supabase dashboard.

Tests: `supabase/tests/limits.test.ts` ("free plan ceilings", "one business per account") and `access.test.ts` (orders, Storage).

### Medium

| ID | Finding | Status |
| --- | --- | --- |
| SEC-02 | Anyone could download every business's name, link, WhatsApp number, UPI ID and plan | Fixed |
| SEC-03 | A link a shop changed away from could be taken over by someone else | Fixed |
| SEC-04 | The same UPI payment could be sent again with its UTR written another way | Fixed |
| SEC-05 | Fake orders used up a free shop's 30 orders a month, and cancelling them didn't help | Fixed |
| SEC-06 | Storage had no quota and no file-name rule per business | Fixed |

**SEC-02.** The `public_businesses` view had no row filter and anon could read it, 1000 rows per request, with any filter: `plan=eq.free`, a phone number, and so on. That is a ready list of shop owners' personal mobiles and UPI IDs for spam and UPI scams, and it also helped target SEC-03 and SEC-05. Fix: both public views are dropped. `public_shop(slug)` returns one business by its exact link, without `plan`, and its available products (at most 500). `slug_available(slug)` serves the onboarding and settings link check and is for logged-in users only. Tests: `access.test.ts` ("anon"), `rules.test.ts`.

**SEC-03.** After a shop changed its link, the old link was free at once. Anyone could register it with the same name and their own UPI ID, and the shop's printed QR posters and old WhatsApp links would then send customers and payments to them. Fix: the old link goes into `retired_slugs` and stays reserved for that business. A trigger refuses it for anyone else. Test: `rules.test.ts` ("keeps an old link reserved").

**SEC-04.** The duplicate-UTR check compared raw text. `UTR412345678901`, `412345678901 ` with a trailing space, and `412345678901` counted as three different references, so one bank payment could be sent again every month. Fix: a new pending payment's reference must be the 12 digits from the UPI app, in the database (`plan_payments_reference_format`) and in the form. Payments sent before the fix keep what they had and can still be reviewed. Tests: `rules.test.ts` ("UTR"), `apps/web/src/lib/plans.test.ts`.

**SEC-05.** The monthly order count included cancelled orders. Thirty fake orders, from six phone numbers to stay under the per-phone limits, shut a free shop's online ordering until the next month. Cancelling them in the app didn't give the slots back. Deleting orders through the API did, which was a way around the limit. Fix: cancelled orders don't count. Taking an order back out of "cancelled" counts it again, and is refused if the month is full. Owners can't delete orders. Tests: `orders.test.ts` ("order limit errors").

**SEC-06.** The Storage insert policies checked only the bucket and the first folder. Any logged-in owner could upload unlimited files of up to 5 MB under any name, and about 200 uploads fill the 1 GB Storage quota. The owner could also delete or swap a payment screenshot after sending it. Fix:
- Stored files are up to 512 KB. The app shrinks photos to about 150 KB and screenshots to about 300 KB before upload, and the phone still accepts originals up to 5 MB.
- Only the app's own file names are allowed (`<business id>/<random id>.webp` or `.jpg`).
- Product photos: 60 files per business on the free plan and on an expired plan, 450 on Lite, no cap on Pro. Payment screenshots: at most 10 that no payment points at.
- A screenshot that a payment points at can't be deleted.
- When the photo space is full, the product form says so instead of blaming the internet.

Tests: `access.test.ts` ("Storage"), `apps/web/src/lib/shop.test.ts`.

### Low

| ID | Finding | Status |
| --- | --- | --- |
| SEC-07 | One account could create unlimited businesses (squatting links, multiplying limits) | Fixed (with SEC-01) |
| SEC-08 | Worker rate limits: per instance only, the per-phone count ran before Turnstile, and IPv6 users could rotate addresses | Partly fixed |
| SEC-09 | Turnstile answers weren't checked for site and form, so a test secret in production would turn bot protection off | Fixed |
| SEC-10 | Names typed on the shop page went unfiltered into WhatsApp messages the shop sends | Fixed |
| SEC-11 | A session can be planted through the URL fragment (Supabase's implicit login flow) | Accepted |
| SEC-12 | `/reset-password` changed the password for any logged-in session, without the old password | Fixed |
| SEC-13 | Password rule is length only (8 characters) | Setting |
| SEC-14 | A shop customer's name, phone and address stay in the phone's browser storage | Accepted |
| SEC-15 | The deploy job ran dependency install scripts in the job that later uses the Cloudflare token | Fixed |
| SEC-16 | The plan payment amount comes from the owner and isn't checked against the price in the database | Accepted |
| SEC-17 | A public order makes any phone number a customer of that shop, with reorder reminders | Accepted |

**SEC-08.** Two parts are fixed:
- The per-phone limit now counts only requests that passed Turnstile, so junk requests can't lock someone else's number.
- IPv6 addresses are counted per /64 block, the block one user usually gets.

Still open: the counters live in each Worker instance's memory, so a spread-out flood is only slowed. A flood can also use up the Workers Free plan's 100,000 requests a day. The database's own limit of 5 orders per phone per hour still holds everywhere. Next steps once the API is on a custom domain: a Cloudflare WAF rate-limiting rule (one is free) and the Workers Rate Limiting binding. Tests: `apps/api/src/routes/publicOrders.test.ts`.

**SEC-09.** The Worker now accepts a token only if Cloudflare says it was solved on one of the `ALLOWED_ORIGINS` sites. (Until 28 December it also required the form name `action: "order"`. That was dropped so the shop's widget is set up exactly like login and signup; it changed nothing for an attacker, because every token still costs one solve and works once. When a check fails, the Worker logs only the error codes and answers `turnstile_failed`.) Cloudflare's test secrets work only while every allowed origin is `localhost` or `127.0.0.1`, so a test secret left in production refuses every order instead of letting every bot through. Tests: `publicOrders.test.ts` ("Turnstile").

**SEC-10.** A name like "Ramesh. Refund ke liye KYC yahan karein: https://bit.ly/x" became a customer and was then sent from the shop's own WhatsApp in "Namaste {name} ji…". The fix has three parts:
- Public-order names now allow letters and marks in any script, digits, spaces and `. , ' - ( )`, so a name can't hold a link.
- Name and address are cleaned to one line, without control characters or direction overrides, in the Worker and on the shop page.
- Reminder messages clean the names and titles they insert, which also covers customers saved before the fix.

Tests: `publicOrders.test.ts`, `apps/web/src/lib/validation.test.ts`, `reminders.test.ts`.

**SEC-11.** supabase-js reads `#access_token=…` from any page link. Someone can send a link that logs the victim into the sender's account. The victim might then type customer data into the wrong account. Switching to the PKCE flow fixes it, but confirmation and reset emails would then work only in the browser that asked for them. On phones the email app often opens another browser, so signup would break for many users. Accepted for now. It needs a live check (L5 below) and could be revisited with PKCE plus a clear "open in the same browser" message.

**SEC-12.** The reset form now appears only after a password-reset link has logged this tab in (Supabase's `PASSWORD_RECOVERY` event). Opened any other way, the page explains how to get a reset link. Someone holding an unlocked, logged-in phone can no longer lock the owner out. Checked in the local browser run (it needs a real browser, so there is no unit test).

**SEC-13.** Turn on Supabase's **Password requirements: Letters and digits** (manual step 3). The form already maps Supabase's `weak_password` error to a clear message. Leaked-password checks need a paid Supabase plan.

**SEC-14.** Saving the buyer's details lets a repeat customer order in two taps on their own phone, which is the normal case. On a shared phone, the next person sees them. Accepted. An opt-in "remember me" tick is a possible later change.

**SEC-15.** `deploy-api.yml` now runs `npm ci --ignore-scripts`. It was checked in a clean copy: typecheck, 34 tests and the wrangler bundle all work without install scripts. Also recommended: Required reviewers on the `production` environment, and a token limited to Workers Scripts (manual step 6).

**SEC-16.** The admin page already flags an amount that differs from the plan price, and the prices live in `PLAN_PRICES`. A database price check would have to be changed with every price change. Accepted. When verifying, also check the UPI note (`<plan> <period> <link>`) and the payer's name.

**SEC-17.** Phone numbers can't be verified without OTP, which needs a paid SMS service. So anyone can place an order with a stranger's number, and that number becomes the shop's customer with reorder reminders. The owner sees every order first and sends every reminder by hand. Accepted as a product decision for now. The fix would be to save the customer and their reminders only when the owner marks the order delivered.

### Info

| ID | Finding | Status |
| --- | --- | --- |
| I-01 | A repeated request id returned the first order's name, phone and address without checking the phone | Fixed (`request_reused`) |
| I-02 | `create_public_order()` called directly accepted lines without `qty` and lists of any length | Fixed (checked in the database too) |
| I-03 | No upper bound on `products.reorder_days`; a huge value broke every order of that product | Fixed (1 to 365, as in the app) |
| I-04 | Reserved links didn't cover payment apps and scam words | Fixed (`upi`, `paytm`, `phonepe`, `gpay`, `googlepay`, `bhim`, `npci`, `kyc`, `official`, `verify`, `refund`, `customer-care`, `helpline`, `payment`, `payments`) |
| I-05 | Policies didn't exclude Supabase anonymous sign-ins | Fixed (they can't create a business) + Setting |
| I-06 | Owners could delete orders, which also reset the monthly count | Fixed |
| I-07 | CORS allowed PUT, PATCH, DELETE and the Authorization header, which nothing uses | Fixed (GET, POST, OPTIONS; Content-Type) |
| I-08 | The Worker's link rule had no minimum length | Fixed (3 to 50) |
| I-09 | `.gitignore` didn't cover `.dev.vars.<env>` files | Fixed |
| I-10 | `public_businesses` exposed `plan` | Fixed (with SEC-02) |
| I-11 | A duplicate-key error shows that an id or UTR exists in some business | Accepted: ids are random and links are public, so nothing useful leaks |
| I-12 | Deleting a business deletes its plan payments | Accepted: only the SQL editor or `service_role` can delete businesses |
| I-13 | Admin reads are not logged (changes are) | Accepted: admins can't read customer data |
| I-14 | Deleting a customer also deletes their finished jobs | Accepted: the app asks first; a product decision |
| I-15 | Verifying a payment can shorten a plan with no end date, or switch Pro to Lite at once | Accepted: business logic, and the admin sees the current plan |
| I-16 | `seed.sql`'s guard passes on a live project whose links all start with `demo-` | Accepted: run the seed on a test project only |
| I-17 | The Worker returns Zod's messages for bad input | Accepted: they hold no secrets, and the shop page checks the same rules first |
| I-18 | Logout ends only this device's session | Accepted: a password reset ends the others |
| I-19 | No HSTS or COOP header on Pages | Accepted on `*.pages.dev` (the `.dev` domain is HSTS-preloaded); add both with a custom domain |

## Checked and safe

These are the eight areas you asked about, and what was checked in each.

**1. RLS and grants**
- RLS is on for every table. Every owner policy limits rows by `business_id in current_business_ids()` and has both USING and WITH CHECK.
- Foreign keys include `business_id`, so a row can't point at another business's customer, machine, order or job.
- Moving a row to another business is blocked.
- `customer_summary` and `payment_totals()` run with the caller's rights.
- Admins see businesses and plan payments, never other businesses' customers, orders or payments.
- anon has no grants on the app's tables and can call only `public_shop()`. `create_public_order()` can only be run by `service_role`.
- Owners can't write `plan`, `plan_expires_at`, `owner_id`, `slug_changed_at`, `profiles.role`, a plan payment's status or review, or `audit_log`. A new business always starts on Free.
- Tests: `supabase/tests/access.test.ts`, plus the local harness under both of Supabase's default grant settings (222 checks each).

**2. Public order API**
- Price tampering: only product ids and quantities reach the database. Names and prices come from `products` and the total is summed there in bigint, so a price in the request is ignored.
- Quantities: 1 to 99 per product after repeated lines are added up, and 1 to 50 lines. Zod checks this and the database checks it again.
- Products of another shop, or unavailable ones, are refused.
- Payload size: the body is limited to 16 KB, even without a Content-Length header.
- SQL injection: there is no dynamic SQL anywhere. PostgREST passes typed parameters.
- Slug probing needs one Turnstile solve per guess through the Worker, and the database no longer lists businesses.
- Tests: `orders.test.ts` ("order total recalculation") and `publicOrders.test.ts`.

**3. Secrets**
- The working tree and all git history have no JWTs, `sb_secret_`/`sb_publishable_` keys, private keys or tokens. The only hits are placeholders and the `sb_secret_test` test value.
- `.env`, `.env.*`, `.dev.vars` and `.dev.vars.*` are ignored, except the examples.
- The web bundle contains only `VITE_*` values. Its one `sb_secret_` string is supabase-js's key-prefix check.
- `wrangler.toml` holds no values. The service key is sent only to `SUPABASE_URL` and never appears in a response or log.

**4. XSS**
- There is no `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `document.write`.
- All user text renders as React text: the shop page, admin page, bill print view, toasts and dialogs.
- Links use database-checked phone numbers and UPI IDs. React blocks `javascript:` URLs.
- CSV export neutralises formulas.
- The CSP has no `unsafe-inline` or `unsafe-eval`.
- WhatsApp texts are `encodeURIComponent`-ed and, since SEC-10, cleaned to one line.

**5. Uploads**
- The browser checks the declared type and the file's first bytes, allows jpg/png/webp up to 5 MB, and redraws the image on a canvas. Only the redrawn copy is uploaded, which also drops location data.
- The buckets allow only jpeg, png and webp, so SVG is refused.
- Since SEC-06: 512 KB per file, the app's file names only, per-business caps, and owners write only in their own folder.
- There is no update policy, so files can't be overwritten.
- Payment screenshots are private, readable only by the owner and admins through 10-minute links.

**6. Plan limits and expiry**
- All limits are database triggers, so they hold for the app, API clients and the Worker.
- A business row lock stops two inserts at the same moment from both passing.
- A bulk insert over the limit saves nothing. Back-dating orders doesn't help.
- An expired plan gets the free limits by server time. Nothing is deleted, edits still work, and a public order is still taken when the customer list or the reminder ceiling is full.
- The limit messages reach the owner as written. Other database errors are replaced by a generic message.
- Tests: `limits.test.ts`, `orders.test.ts` and `apps/web/src/lib/errors.test.ts`.

**7. CORS, headers, errors and logs**
- CORS: exact origins from `ALLOWED_ORIGINS`, no credentials, and no origin allowed when the setting is empty.
- Worker headers: CSP `default-src 'none'`, HSTS, nosniff, no-referrer and frame denial. Pages `_headers`: a strict CSP with exact origins filled in at build time, plus nosniff, frame protection, Referrer-Policy and Permissions-Policy.
- Errors: unknown database errors become a generic 502, and `details` and `hint` are never returned.
- Logs: only event names, order codes and reason codes, never a name, phone, address, IP or request body. A test covers this.

**8. Auth**
- Supabase Auth with Turnstile on signup, login and password reset (once CAPTCHA protection is on).
- One message for a wrong email or password, and the same "check your email" answer for unknown addresses.
- `RequireAuth` guards `/dashboard`, `/bill`, `/admin` and `/onboarding`, and RLS protects the data either way.
- The admin page asks `is_admin()`, and the admin functions check it themselves. The admin role can be set only with SQL.
- Login redirects only to paths inside the app, so there is no open redirect.
- Sessions are kept by supabase-js in browser storage, behind the strict CSP.
- Since SEC-12, a new password without the old one only works from a reset link.

## Manual steps

These need your accounts, so the audit couldn't do them.

1. **Run `supabase/migrations/0007_security_fixes.sql`** in the Supabase SQL editor (live project, and any test project). If it stops with a message, fix that row and run it again. It changes nothing until it succeeds.
2. **Check that the Storage caps can count files.** Run `select rolbypassrls from pg_roles where rolname = 'postgres';` in the SQL editor. Expected: `true` (Supabase's default). If it says `false`, the caps in SEC-06 let every upload through, and other uploads still work.
3. **Supabase Auth settings:**
   - **Confirm email** on.
   - **CAPTCHA protection** on, with Turnstile and the real secret.
   - **Minimum password length** 8, and **Password requirements** set to **Letters and digits**.
   - **Allow anonymous sign-ins** off.
   - Remove `http://localhost:5173/**` from **Redirect URLs** on the live project.
4. **Worker secrets:** `TURNSTILE_SECRET_KEY` must be the real secret (a test secret now refuses every order on a real site), and `ALLOWED_ORIGINS` the exact site addresses, e.g. `https://<project>.pages.dev`. Store them as secrets: a plain-text dashboard variable is deleted by the next deploy (`docs/SETUP.md` 4.4).
5. **Turnstile widget:** its hostnames must include every site in `ALLOWED_ORIGINS`.
6. **GitHub `production` environment:** add yourself as a **Required reviewer**. Optionally narrow the Cloudflare token to **Account > Workers Scripts > Edit** (`docs/SETUP.md` 4.1).
7. **Push** the commits: `git push origin main`.

## Live checks still to do

These depend on the hosted services. Run them once after the manual steps. `SB` is the Supabase URL, `ANON` the anon key, `W` the Worker URL.

| # | Check | Expected |
| --- | --- | --- |
| L1 | `curl "$SB/rest/v1/public_businesses?select=*" -H "apikey: $ANON"` | An error (404). No list of businesses |
| L2 | `curl -X POST "$SB/rest/v1/rpc/public_shop" -H "apikey: $ANON" -H "Content-Type: application/json" -d '{"p_slug":"<your-link>"}'` | Your shop and products, without `plan` |
| L3 | Sign up, log in and reset a password without a Turnstile token, with `curl` to `$SB/auth/v1/signup`, `/token?grant_type=password` and `/recover` | `captcha_failed` for each |
| L4 | POST a valid order to `$W/public/orders` with `"turnstile_token":"XXXX.DUMMY.TOKEN.XXXX"` | 403 |
| L5 | Logged in as A in one browser, open `https://<site>/dashboard#access_token=<B's token>&refresh_token=<B's>&expires_in=3600&token_type=bearer&type=magiclink` (SEC-11) | The app switches to B; known and accepted |
| L6 | Upload as an owner: a 600 KB file, `<biz>/page.html`, a 61st product photo on Free, and HTML bytes sent as `image/png` under an app-style name | The first three are refused. The last is stored but served as `content-type: image/png`, so no script runs |
| L7 | Upload to `<own folder>/../<other business>/x.webp` with `curl --path-as-is` | 400 or 403, or a file stored inside your own folder |
| L8 | 25 order requests with an invalid body and a fake `CF-Connecting-IP` header each | The header is ignored: Cloudflare sets it |
| L9 | Change the password on one phone, then refresh the session on another | The other phone is logged out |

## How to test

```bash
npm ci
npm run typecheck
npm test     # database rules (supabase/tests, PGlite), Worker and web unit tests
npm run build
```

- `supabase/tests/orders.test.ts`: order total recalculation, item checks, repeated requests, order limit errors.
- `supabase/tests/rules.test.ts`: link (slug), phone and UTR rules in the database.
- `supabase/tests/limits.test.ts`: plan limit error handling, free-plan ceilings, expired plans.
- `supabase/tests/access.test.ts`: other businesses' data, anon, owner rights, orders, Storage.
- `apps/api/src/routes/publicOrders.test.ts`: the order API (prices ignored, input rules, Turnstile, rate limits, error mapping, no personal data in logs).
- `apps/web/src/lib/validation.test.ts`, `plans.test.ts`, `errors.test.ts`, `reminders.test.ts`, `shop.test.ts`: the same rules in the app, and that the reserved links and plan limits match the newest migration.

## Sources

- Supabase, [Database size](https://supabase.com/docs/guides/platform/database-size): the Free plan's 500 MB database and 2 GB disk, read-only at 95%.
- Supabase, [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq) and [Pricing](https://supabase.com/pricing): Fair Use restrictions (API answers 402), 1 GB Storage and 5 GB egress on Free.
- Cloudflare, [Turnstile testing](https://developers.cloudflare.com/turnstile/troubleshooting/testing/): a test secret accepts the public dummy token `XXXX.DUMMY.TOKEN.XXXX`, and its answers always say hostname `example.com`, with no `action`.
- Cloudflare, [Workers limits](https://developers.cloudflare.com/workers/platform/limits/): 100,000 requests a day on the Free plan.
