# Supabase database

| File | What it does |
| --- | --- |
| `migrations/0001_init.sql` | Tables, Row Level Security (RLS), grants, plan limits, audit log |
| `migrations/0002_slug_change_once.sql` | Owners can change their public link (slug) only once (since `0010`: once in 30 days) |
| `migrations/0003_reminders.sql` | Reminder sent time, amount on payment dues, per-customer totals (`customer_summary`) |
| `migrations/0004_shop.sql` | Product photos (Storage bucket and rules), public orders through the Worker, payments against orders |
| `migrations/0005_service.sql` | Machine service schedules and their reminders, finishing jobs with payment, payments against jobs |
| `migrations/0006_plans_admin.sql` | Plan payments with UTR and screenshot, the admin review that switches on the plan, admin business list, payment totals, names in `customer_summary` for the udhaar list |
| `migrations/0007_security_fixes.sql` | Fixes from the security audit (`docs/SECURITY-AUDIT.md`): shop pages by exact link only, one business per account, old links stay reserved, free-plan ceilings, Storage file rules, 12-digit UTRs |
| `migrations/0008_email_notifications.sql` | Optional customer email on orders, the UPI payment check (UTR, Verify, Reject), and `notification_log`, one row per order email |
| `migrations/0009_brand_product.sql` | Shop profile (photos, category, address, opening hours), WhatsApp message templates, dashboard numbers, online payment through each shop's own Razorpay account, shop links for the sitemap |
| `migrations/0010_staff_links.sql` | Staff logins (manager, staff), invites, the shop's log, changing the public link once in 30 days with a redirect from old links |
| `migrations/0011_shop_insights.sql` | The shop page as a small website (owner, theme, social links, map), product categories and offers, visit counts, "Aaj ka kaam" lists, monthly report |
| `migrations/0012_shop_domains.sql` | A Pro shop on its own domain, and shop pages of Pro shops without our name |
| `seed.sql` | Demo data for testing only |
| `tests/` | Automated tests of these rules. `npm test -w supabase` runs every migration and the seed in an in-memory Postgres (PGlite), then tries them as anon, owners and the Worker. CI runs them on every push. |

## 1. Run the SQL in the Supabase dashboard

1. Open your project at https://supabase.com/dashboard, then **SQL Editor > New query**.
2. Paste all of `migrations/0001_init.sql` and click **Run**. Expected: "Success. No rows returned". The file runs in one transaction, so an error leaves nothing half-created. Run it only once.
3. Do the same with `0002_slug_change_once.sql`, `0003_reminders.sql`, `0004_shop.sql`, `0005_service.sql`, `0006_plans_admin.sql`, `0007_security_fixes.sql`, `0008_email_notifications.sql`, `0009_brand_product.sql`, `0010_staff_links.sql`, `0011_shop_insights.sql` and `0012_shop_domains.sql`, in that order. The web app needs all of them: without them, pages show "Could not load" errors. If `0007` stops with a message (an account with two businesses, or a link that is now reserved), fix that row as the message says, then run the file again. It changes nothing until it succeeds.
4. **On a test project only:** open another new query, paste all of `seed.sql` and click **Run**. It adds two demo businesses, `demo-kirana` (owner A, shop) and `demo-cooling` (owner B, service). The demo users have no password, so nobody can log in as them.

## 2. Make yourself admin

Create your user first (app signup, or **Authentication > Users > Add user**). Then run this line with your email:

```sql
insert into public.profiles (id, role) select id, 'admin' from auth.users where email = 'you@example.com' on conflict (id) do update set role = 'admin' returning id, role;
```

One row back means it worked. No rows means no user has that email.

Then log in to the app and open `/admin` (or **Settings > Open admin panel**). It lists all businesses with their customer counts and the plan payments waiting to be checked. **Verify** switches on the plan; **Reject** changes only the payment. The same from code:

```js
// Verify (true) or reject (false) a plan payment. Verify also sets the plan and its end date.
await supabase.rpc("admin_review_plan_payment", {
  p_payment_id: paymentId,
  p_verify: true,
  p_note: null, // optional note the shop sees, max 200 letters
});

// Change a plan by hand (p_expires_at: null means it never expires)
await supabase.rpc("admin_set_business_plan", {
  p_business_id: businessId,
  p_plan: "lite",
  p_expires_at: "2027-12-31T23:59:59+05:30",
});
```

Every plan change and payment review is recorded in `audit_log`, with the admin as the actor.

## 3. RLS tests

Run `seed.sql` first. Run each block **on its own** in the SQL editor. Each block is rolled back or fails, so nothing is saved.

In the blocks, `set local role` and `request.jwt.claims` make the query run as that user.

### Test 1: owner A cannot read owner B's customers

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select
  count(*) filter (where business_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') as own_customers,
  count(*) filter (where business_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') as owner_b_customers
from public.customers;
rollback;
```

**Pass:** `own_customers = 3`, `owner_b_customers = 0`.

### Test 2: anon cannot read orders

```sql
begin;
set local role anon;
select count(*) from public.orders;
rollback;
```

**Pass:** error `permission denied for table orders`.

### Test 3: anon can open one shop by its link, and nothing more

```sql
begin;
set local role anon;
select p ->> 'name' as name, p ->> 'price_paise' as price_paise, p ->> 'unit' as unit
from jsonb_array_elements(public.public_shop('demo-kirana') -> 'products') as p;
rollback;
```

**Pass:** 3 rows: Atta 5 kg, Milk 1 litre, Water jar 20 L. The unavailable pickle is hidden. There is no list of all businesses: `select * from public.businesses` as anon fails with `permission denied`.

### Test 4: owner cannot change their own plan

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
update public.businesses set plan = 'pro' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
rollback;
```

**Pass:** error `permission denied for table businesses`.

### Test 5: the 51st customer on the free plan fails

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
-- Fill demo-kirana up to exactly 50 customers. This part works.
insert into public.customers (business_id, name, phone)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Test ' || g, (7000000000 + g)::text
from generate_series(1, 50 - (select count(*) from public.customers
                              where business_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) as g;
-- Customer number 51. This must fail.
insert into public.customers (business_id, name, phone)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Customer 51', '7999999999');
rollback;
```

**Pass:** error `Plan limit reached: the free plan allows 50 customers. Upgrade your plan to add more.`

## How access works

- **Grants and RLS both apply.** New Supabase projects do not grant table access automatically, so the migration grants each role exactly what it needs.
- **Plan fields are protected by column grants.** Logged-in users have no insert or update privilege on `businesses.plan` or `plan_expires_at`, so Postgres rejects the request before RLS runs. Send only editable columns when you update a business: `name`, `slug`, `type`, `whatsapp_number`, `upi_id`, `city`, `is_open`, `logo_path`, `cover_path`, `category`, `address`, `opens_at`, `closes_at`, `weekly_off`, `list_in_search`, `message_templates`, `staff_can_edit_price`, `tagline`, `about`, `owner_name`, `owner_photo_path`, `theme`, `instagram_url`, `facebook_url`, `youtube_url`, `x_url`, `maps_url`, `pincode`, `lat`, `lng`.
- **Admins change plans through `admin_set_business_plan()`**, which checks the admin role itself.
- **One business per account** (a unique index on `owner_id`). Supabase anonymous sign-ins can't create one.
- **Owners can only submit plan payments as `pending`**, and only these columns: `business_id`, `plan`, `period` (monthly or yearly), `amount_paise`, `method`, `reference` (the UTR) and `screenshot_path`. They cannot edit or delete them. The UTR must be the 12 digits from the UPI app, and can be sent only once, unless that payment was rejected. At most 3 payments per business can wait to be checked at a time.
- **Plan payments are reviewed only through `admin_review_plan_payment()`.** Nobody can update `plan_payments` directly. The function checks the admin role, then in one transaction marks the payment verified or rejected (with an optional note) and, on verify, sets the plan and `plan_expires_at`: +30 days for monthly, +365 days for yearly. Renewing the same plan before it ends adds to the current end date; anything else starts from now.
- **Payment screenshots** are in the private `plan-payment-proofs` bucket (jpg/png/webp, stored files max 512 KB), in the business's own `<business_id>/` folder, named `<random id>.webp` or `.jpg`. Only the owner and admins can read them; the admin page opens them with links that work for 10 minutes. A screenshot that a payment points at can't be deleted, and a business can keep at most 10 that no payment points at.
- **`admin_list_businesses()`** gives admins every business (newest 200, or a search by name or link) with its customer count. Admins cannot read customer details.
- **`payment_totals()`** counts and adds up a business's payments, from a date and for one method or all. It runs with the caller's permissions.
- **`anon` can only call `public_shop(slug)`**: one business by its exact link (name, link, type, WhatsApp number, UPI ID, open or closed, profile, and whether online payment is on: `live`, `test` or nothing) and its available products, at most 500. `anon` can't list businesses. The Worker can list only the links of shops that allow it (`sitemap_shops()`, `list_in_search`), for `/sitemap.xml`. Public orders go through the Worker using `service_role`.
- **Roles.** `businesses.owner_id` is the owner. `business_members` holds managers and staff; one person can have a different role in each shop. `member_business_ids('manager')` and `member_business_ids('staff')` are used by the RLS policies, so removing someone (or a plan that allows fewer staff) takes effect on their next request. Managers: products, orders, customers, reminders, jobs, payments and reports. Staff: read products and orders, move an order forward, change stock, and the price only when `staff_can_edit_price` is on (`guard_product_update`, `guard_order_update`). Only the owner can update `businesses` (UPI ID, link, profile), see the plan payments, connect Razorpay, or manage staff.
- **Staff invites** are made by the Worker with `create_staff_invite()`. Only a hash of the token is saved. An invite works 7 days, once, and only for a login with the invited and confirmed email address. Plan limits: Free 0, Lite 2, Pro 5 (open invites count too).
- **`business_activity()`** shows the owner who changed what. The day-to-day work is written down only while the shop has staff. Nobody can change or delete the log through the API.
- **`slug_check(slug)`** answers `ok`, `yours`, `taken`, or why a link is not allowed; `slug_available()` stays for older app versions. The unique index has the last word. A link a business changed away from stays reserved for that business (`retired_slugs`) and `public_shop()` still finds the shop by it, so old posters and QR codes keep working. The app promises 90 days; nothing ends it today.
- **Visit counts.** The Worker calls `record_visit()` with a random number from the visitor's browser, different for every shop. `shop_visits` (one row per visitor, product and day) is kept 90 days, `shop_daily` and `product_daily` keep totals. Nobody can read these tables; owners and managers get numbers from `shop_activity()`. An order links the number to that shop's customer (`link_visitor()`), and STOP breaks the link again. `daily_cleanup()` runs from the Worker's daily cron.
- **Plan limits are database triggers**, so they also apply to the Worker. Cancelled orders don't count towards the 30 a month; taking an order back out of "cancelled" counts again. On the free plan (and an expired plan), reminders (10000), machines (500), jobs (2000) and payments (5000) have ceilings too, far above what a 50-customer business needs, so one free account can't fill the shared database.
- **Orders come only from the shop page.** Owners can change an order's `status` and `payment_status`, nothing else, and can't add or delete orders.
- **`customer_summary`** gives each customer's orders, jobs, total paid and udhaar balance (delivered orders + done jobs − payments), plus name, phone and opt-out for the udhaar list. It runs with the caller's permissions, so RLS applies as usual.
- **Reminder sent time** comes from the database: a trigger sets `due_items.sent_at` whenever the app marks a due item as sent.
- **Public orders** are created only by `create_public_order()`, which only `service_role` (the Worker) may run. In one transaction it checks the items (1 to 50 lines, each a product id and a quantity; at most 99 of one product), takes names and prices from `products` (never from the request), refuses closed shops and unavailable items, applies the monthly order limit, finds or adds the customer by phone, saves the order and sets reorder reminders (`due_date` = today + `reorder_days`, India time). A repeated `request_id` returns the first order instead of creating a second one, but only to the same phone number. If the customer limit or the reminder ceiling is full, the order is still saved.
- **Product photos** are in the public `product-images` bucket (jpg/png/webp, stored files max 512 KB, enforced by Storage; the app shrinks photos to about 150 KB first). Owners can add or delete files only in their own `<business_id>/` folder, named `<random id>.webp` or `.jpg` (plus a `-thumb` copy). A business can keep 60 files on the free plan (and an expired plan) and 450 on Lite; Pro has no cap. `products.image_path` must point into the product's own business folder.
- **Payments against an order** (`payments.order_id`) set the order's `payment_status` through a trigger: partial or paid, from the total paid.
- **UPI payment check**: `orders.payment_claim` goes `unpaid` → `payment_claimed` (the customer sent a UTR, through the Worker's `claim_order_payment()`) → `verified` or `rejected`. Only the shop's owner decides, with `review_order_payment()`; owners can't write these columns directly. Verify records a UPI payment for what is still due, so `payment_status` and udhaar follow. One UTR can be used for one order of a business; a rejected UTR can be sent again.
- **Online payment (Razorpay)**: `payment_gateways` (one per business; both secrets are encrypted by the Worker before they arrive), `gateway_payments` (one Razorpay order per attempt) and `gateway_events` (webhook messages already handled). Nobody but the Worker can read or write them, not even the shop. Only `gateway_confirm()` marks an order paid: the Razorpay order id must belong to that shop and the amount must match, and test keys never do it. It records one payment (method `other`), so `payment_status` and udhaar follow. Connecting and disconnecting add a row to `audit_log`.
- **`notification_log`** has one row per order email: kind, masked address, and `sent`, `failed` or `skipped` (daily limit). Owners read only their own rows; only the Worker writes. Each kind is sent once per order, except "payment check karo", which can follow a rejection. The customer's email address is only in `orders.customer_email`, which the owner can read and the public can't.
- **Machine reminders** are kept by a trigger on `assets`. Service due = last service date (or installed date, or the day it was added) + `service_interval_days`. AMC due = `amc_expires_on` − 15 days. Changing those fields moves the open reminder; clearing them dismisses it. A machine's reminders point at it (`due_items.asset_id`) and are deleted with it.
- **Finishing a job**: `complete_job()` marks it done and records the payment in one step, with the owner's own permissions. A done job on a machine sets the machine's last service date, which marks its open service reminder done and adds the next one (done date + interval).
- **Payments against a job** (`payments.job_id`) set the job's payment status, like orders.
- **The public link changes once in 30 days.** A trigger stamps `slug_changed_at` and refuses the next change until then. Owners cannot write that column. An admin can allow one more change with **Allow link change** on `/admin` (`admin_allow_link_change()`).
- **Expected Security Advisor warnings:** security definer functions that others may call: `public_shop()` (anon and logged-in users; one shop by its exact link), `staff_invite_info()` (the shop's name for someone who holds the secret invite link), `slug_check()`, `slug_available()`, `current_business_ids()`, `member_business_ids()` and `is_admin()` (logged-in users; the RLS policies need the last three), `my_businesses()`, `business_activity()`, `accept_staff_invite()`, `shop_activity()` and `customer_last_visit()` (they check the caller themselves), and `admin_set_business_plan()`, `admin_allow_link_change()`, `admin_list_businesses()` and `admin_review_plan_payment()` (they check the admin role themselves). `private.storage_has_room()` is used by the Storage policies; the `private` schema is not exposed by the API. "RLS enabled, no policy" on `retired_slugs`, `audit_log`, `payment_gateways`, `gateway_payments`, `gateway_events`, `shop_visits`, `shop_daily` and `product_daily` is on purpose: nobody reads them through the API.
