// Test helper: an in-memory Postgres (PGlite) with what Supabase provides, then every
// file in migrations/ in order, then seed.sql. Tests act as anon, an owner or the Worker
// (service_role) the same way Supabase's API does: a database role plus JWT claims.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

const DIR = new URL("../", import.meta.url); // the supabase/ folder

// Roles, auth.uid() / auth.jwt() reading the request's JWT claims, and the Storage tables.
const SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text unique,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz, confirmation_token text,
    email_change text, email_change_token_new text, recovery_token text);
  create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$
    select (auth.jwt() ->> 'sub')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (
    id text primary key, name text not null unique, owner uuid, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[],
    created_at timestamptz default now(), updated_at timestamptz default now());
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id),
    name text not null, owner uuid, metadata jsonb,
    created_at timestamptz default now(), updated_at timestamptz default now(),
    unique (bucket_id, name));
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
    declare parts text[];
    begin
      parts := string_to_array(name, '/');
      return parts[1:array_length(parts, 1) - 1];
    end $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
`;

// `last`: stop after this migration, e.g. "0008", like a project where the newer ones were not run.
export async function startDatabase(last = "9999"): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE);
  const files = readdirSync(new URL("migrations/", DIR)).filter((f) => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= last).sort();
  for (const file of files) await db.exec(readFileSync(new URL(`migrations/${file}`, DIR), "utf8"));
  await db.exec(readFileSync(new URL("seed.sql", DIR), "utf8"));
  return db;
}

// The seed data (seed.sql).
export const OWNER_A = "11111111-1111-4111-8111-111111111111"; // owns the shop
export const OWNER_B = "22222222-2222-4222-8222-222222222222"; // owns the service business
export const NEW_USER = "33333333-3333-4333-8333-333333333333"; // has no business yet
export const SHOP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"; // demo-kirana
export const SERVICE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // demo-cooling
export const SHOP_CUSTOMER = "a0000000-0000-4000-8000-000000000001"; // Ramesh Kumar, 9000000101
export const SERVICE_CUSTOMER = "b0000000-0000-4000-8000-000000000001";
export const ATTA = "a1000000-0000-4000-8000-000000000001"; // ₹250, reorder every 30 days
export const MILK = "a1000000-0000-4000-8000-000000000002"; // ₹64
export const WATER = "a1000000-0000-4000-8000-000000000003"; // ₹40
export const PICKLE = "a1000000-0000-4000-8000-000000000004"; // ₹220, not available

export type Who =
  | "postgres" // the SQL editor: no RLS
  | { role: "anon" | "authenticated" | "service_role"; claims?: Record<string, unknown> };
export const ANON: Who = { role: "anon", claims: { role: "anon" } };
export const WORKER: Who = { role: "service_role", claims: { role: "service_role" } };
export const owner = (sub: string, extra: Record<string, unknown> = {}): Who => ({
  role: "authenticated",
  claims: { sub, role: "authenticated", ...extra },
});

export type Row = Record<string, any>;
export type Result = { rows: Row[]; affected: number; error?: string };
export type Sql = (who: Who, sql: string, params?: readonly unknown[]) => Promise<Result>;

// Runs `fn` in a transaction that is always rolled back, so every test starts from the
// seed. Each statement runs on its own savepoint: an error is returned, not thrown, and
// undoes only that statement.
export async function rolledBack(db: PGlite, fn: (sql: Sql) => Promise<void>) {
  await db.exec("begin");
  try {
    await fn(async (who, sql, params = []) => {
      await db.exec("savepoint step");
      try {
        if (who !== "postgres") {
          await db.query("select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)", [
            JSON.stringify(who.claims ?? {}),
            who.role,
          ]);
        }
        const res = await db.query<Row>(sql, [...params]);
        await db.exec("reset role; release savepoint step");
        return { rows: res.rows, affected: res.affectedRows ?? 0, error: undefined };
      } catch (e) {
        await db.exec("rollback to savepoint step; reset role");
        return { rows: [], affected: 0, error: (e as Error).message };
      }
    });
  } finally {
    await db.exec("rollback");
  }
}

// A public order through create_public_order(), as the Worker sends it.
export function placeOrder(
  sql: Sql,
  items: unknown,
  { slug = "demo-kirana", phone = "9811111111", requestId = null as string | null, name = "Test Buyer" } = {},
) {
  return sql(
    WORKER,
    "select public.create_public_order($1, coalesce($2::uuid, gen_random_uuid()), $3::jsonb, $4, $5, '') as o",
    [slug, requestId, JSON.stringify(items), name, phone],
  );
}
