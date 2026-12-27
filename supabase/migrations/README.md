# Supabase migrations

SQL files go in this folder, named in order, e.g. `0001_init.sql`, `0002_orders.sql`.

## How to run a migration (Supabase SQL editor)

1. Open your project at https://supabase.com/dashboard.
2. Go to **SQL Editor** and click **New query**.
3. Paste the contents of the next migration file, in number order.
4. Click **Run**. Check that it says "Success".
5. Never edit a migration that has already been run. Add a new file instead.

Rules for every migration:
- Enable Row Level Security on every new table.
- Add policies so a business can only access its own rows.
- Grant access explicitly (`revoke all` first). New Supabase projects grant nothing by default, and `service_role` needs grants too.
- Store money as integer paise.

Full run and test steps are in [`../README.md`](../README.md).
