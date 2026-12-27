-- DEMO DATA FOR LOCAL TESTING ONLY. Never run this on your live database.
-- Run after all files in migrations/. Safe to run more than once.
-- The demo users have no password, so nobody can log in as them.

begin;

do $$
begin
  if exists (select 1 from public.businesses where slug not like 'demo-%') then
    raise exception 'Refusing to seed: this database has non-demo businesses.';
  end if;
end $$;

-- Two demo owners. The signup trigger creates their profiles.
insert into auth.users
  (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
   confirmation_token, email_change, email_change_token_new, recovery_token)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-111111111111',
   'authenticated', 'authenticated', 'demo-owner-a@example.com',
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-4222-8222-222222222222',
   'authenticated', 'authenticated', 'demo-owner-b@example.com',
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

-- A = shop mode, B = service mode.
insert into public.businesses (id, owner_id, name, slug, type, whatsapp_number, upi_id, city)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111',
   'Demo Kirana Store', 'demo-kirana', 'shop', '9000000001', 'demo-kirana@invalid', 'Pune'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222',
   'Demo Cooling Services', 'demo-cooling', 'service', '9000000002', 'demo-cooling@invalid', 'Nagpur')
on conflict do nothing;

insert into public.customers (id, business_id, name, phone, address, opt_out_reminders)
values
  ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Ramesh Kumar', '9000000101', 'Lane 2, Kothrud', false),
  ('a0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Sunita Sharma', '9000000102', null, false),
  ('a0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Imran Shaikh', '9000000103', null, true),
  ('b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'Priya Nair', '9000000201', 'Flat 12, Dharampeth', false),
  ('b0000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'Vikas Patil', '9000000202', null, false)
on conflict do nothing;

-- Prices in paise: 25000 = Rs 250.
insert into public.products
  (id, business_id, name, price_paise, unit, reorder_days, is_available, sort_order)
values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Atta 5 kg', 25000, 'bag', 30, true, 1),
  ('a1000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Milk 1 litre', 6400, 'litre', 1, true, 2),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Water jar 20 L', 4000, 'jar', 3, true, 3),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'Mango pickle 1 kg', 22000, 'jar', 60, false, 4)
on conflict do nothing;

insert into public.orders
  (id, business_id, customer_id, customer_name, customer_phone, items, total_paise, status,
   payment_status)
values
  ('a2000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'Ramesh Kumar', '9000000101',
   '[{"product_id":"a1000000-0000-4000-8000-000000000001","name":"Atta 5 kg","qty":1,"price_paise":25000},
     {"product_id":"a1000000-0000-4000-8000-000000000002","name":"Milk 1 litre","qty":2,"price_paise":6400}]',
   37800, 'delivered', 'pending')
on conflict do nothing;

insert into public.assets
  (id, business_id, customer_id, type, brand, model, installed_on, amc_expires_on)
values
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000001', 'AC', 'Voltas', '1.5 ton split',
   current_date - 350, current_date + 15),
  ('b1000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000002', 'RO', 'Kent', 'Grand', current_date - 180, null)
on conflict do nothing;

insert into public.jobs
  (id, business_id, customer_id, asset_id, title, scheduled_on, amount_paise)
values
  ('b2000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001',
   'AC servicing', current_date + 2, 60000)
on conflict do nothing;

-- Titles are written to fit the WhatsApp messages, e.g. "Aapke {AC} ka AMC ...".
insert into public.due_items
  (id, business_id, customer_id, kind, title, due_date, source_id, amount_paise)
values
  ('a3000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'reorder', 'Atta 5 kg', current_date + 20,
   'a1000000-0000-4000-8000-000000000001', null), -- reorder: source = the product
  ('a3000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'payment', 'Udhaar', current_date,
   'a2000000-0000-4000-8000-000000000001', 37800),
  ('b3000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000001', 'amc', 'AC', current_date + 15,
   'b1000000-0000-4000-8000-000000000001', null),
  ('b3000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000002', 'service', 'RO', current_date + 5,
   'b1000000-0000-4000-8000-000000000002', null)
on conflict do nothing;

insert into public.payments (id, business_id, customer_id, amount_paise, method, note)
values
  ('b4000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'b0000000-0000-4000-8000-000000000002', 50000, 'upi', 'RO service')
on conflict do nothing;

insert into public.plan_payments (id, business_id, plan, amount_paise, method, reference)
values
  ('b5000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
   'lite', 19900, 'upi', 'DEMO-REF-001')
on conflict do nothing;

commit;
