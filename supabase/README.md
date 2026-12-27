# Supabase database

| File | What it does |
| --- | --- |
| `migrations/0001_init.sql` | Tables, Row Level Security (RLS), grants, plan limits, audit log |
| `migrations/0002_slug_change_once.sql` | Owners can change their public link (slug) only once |
| `migrations/0003_reminders.sql` | Reminder sent time, amount on payment dues, per-customer totals (`customer_summary`) |
| `migrations/0004_shop.sql` | Product photos (Storage bucket and rules), public orders through the Worker, payments against orders |
| `migrations/0005_service.sql` | Machine service schedules and their reminders, finishing jobs with payment, payments against jobs |
| `migrations/0006_plans_admin.sql` | Plan payments with UTR and screenshot, the admin review that switches on the plan, admin business list, payment totals, names in `customer_summary` for the udhaar list |
| `seed.sql` | Demo data for testing only |

## 1. Run the SQL in the Supabase dashboard

1. Open your project at https://supabase.com/dashboard, then **SQL Editor > New query**.
2. Paste all of `migrations/0001_init.sql` and click **Run**. Expected: "Success. No rows returned". The file runs in one transaction, so an error leaves nothing half-created. Run it only once.
3. Do the same with `0002_slug_change_once.sql`, `0003_reminders.sql`, `0004_shop.sql`, `0005_service.sql` and `0006_plans_admin.sql`, in that order. The web app needs all of them: without them, pages show "Could not load" errors.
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

### Test 3: anon can read public_products

```sql
begin;
set local role anon;
select name, price_paise, unit from public.public_products order by sort_order;
rollback;
```

**Pass:** 3 rows: Atta 5 kg, Milk 1 litre, Water jar 20 L. The unavailable pickle is hidden.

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
- **Plan fields are protected by column grants.** Logged-in users have no insert or update privilege on `businesses.plan` or `plan_expires_at`, so Postgres rejects the request before RLS runs. Send only editable columns when you update a business: `name`, `slug`, `type`, `whatsapp_number`, `upi_id`, `city`, `is_open`.
- **Admins change plans through `admin_set_business_plan()`**, which checks the admin role itself.
- **Owners can only submit plan payments as `pending`**, and only these columns: `business_id`, `plan`, `period` (monthly or yearly), `amount_paise`, `method`, `reference` (the UTR) and `screenshot_path`. They cannot edit or delete them. A UTR can be sent only once, unless that payment was rejected. At most 3 payments per business can wait to be checked at a time.
- **Plan payments are reviewed only through `admin_review_plan_payment()`.** Nobody can update `plan_payments` directly. The function checks the admin role, then in one transaction marks the payment verified or rejected (with an optional note) and, on verify, sets the plan and `plan_expires_at`: +30 days for monthly, +365 days for yearly. Renewing the same plan before it ends adds to the current end date; anything else starts from now.
- **Payment screenshots** are in the private `plan-payment-proofs` bucket (jpg/png/webp, max 5 MB), in the business's own `<business_id>/` folder. Only the owner and admins can read them; the admin page opens them with links that work for 10 minutes.
- **`admin_list_businesses()`** gives admins every business (newest 200, or a search by name or link) with its customer count. Admins cannot read customer details.
- **`payment_totals()`** counts and adds up a business's payments, from a date and for one method or all. It runs with the caller's permissions.
- **`anon` reads only `public_businesses` and `public_products`.** Public orders go through the Worker using `service_role`.
- **Plan limits are database triggers**, so they also apply to the Worker.
- **`customer_summary`** gives each customer's orders, jobs, total paid and udhaar balance (delivered orders + done jobs − payments), plus name, phone and opt-out for the udhaar list. It runs with the caller's permissions, so RLS applies as usual.
- **Reminder sent time** comes from the database: a trigger sets `due_items.sent_at` whenever the app marks a due item as sent.
- **Public orders** are created only by `create_public_order()`, which only `service_role` (the Worker) may run. In one transaction it takes names and prices from `products` (never from the request), refuses closed shops and unavailable items, applies the monthly order limit, finds or adds the customer by phone, saves the order and sets reorder reminders (`due_date` = today + `reorder_days`, India time). A repeated `request_id` returns the first order instead of creating a second one. If the customer limit is full the order is still saved, without a customer record.
- **Product photos** are in the public `product-images` bucket (jpg/png/webp, max 5 MB, enforced by Storage). Owners can add or delete files only in their own `<business_id>/` folder. `products.image_path` must point into the product's own business folder.
- **Payments against an order** (`payments.order_id`) set the order's `payment_status` through a trigger: partial or paid, from the total paid.
- **Machine reminders** are kept by a trigger on `assets`. Service due = last service date (or installed date, or the day it was added) + `service_interval_days`. AMC due = `amc_expires_on` − 15 days. Changing those fields moves the open reminder; clearing them dismisses it. A machine's reminders point at it (`due_items.asset_id`) and are deleted with it.
- **Finishing a job**: `complete_job()` marks it done and records the payment in one step, with the owner's own permissions. A done job on a machine sets the machine's last service date, which marks its open service reminder done and adds the next one (done date + interval).
- **Payments against a job** (`payments.job_id`) set the job's payment status, like orders.
- **The public link changes only once.** A trigger stamps `slug_changed_at` on the first change and refuses the next one. Owners cannot write that column. To allow one more change, run `update public.businesses set slug_changed_at = null where slug = 'their-slug';` in the SQL editor.
- **Expected Security Advisor warnings:** "Security Definer View" on both public views (they expose selected columns without opening the tables), and security definer functions callable by logged-in users: `current_business_ids()` and `is_admin()` (the RLS policies need them) and `admin_set_business_plan()`, `admin_list_businesses()` and `admin_review_plan_payment()` (they check the admin role themselves).
