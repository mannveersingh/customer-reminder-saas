# Customer Reminder SaaS

> "Customer Reminder" is a placeholder. The brand name and domain are not final. The name is set in one place per app: `APP_NAME` in `apps/web/src/config.ts` and `apps/api/src/config.ts`.

A SaaS for local businesses in India, with two modes.

**Status:** early development. Built: signup, login, onboarding, settings, customers (with CSV import/export), dues with WhatsApp reminders, the Today page, shop mode (products with photos, the public order page, orders), service mode (machines, jobs, AMC renewals), payments with the udhaar list, plans (pay by UPI, admin verifies), the admin page, the public landing, Privacy Policy and Terms pages, CI/CD (GitHub Actions for checks and the Worker deploy, Cloudflare Pages for the web app; see `docs/SETUP.md` section 4), and a security audit with its fixes and database tests (`docs/SECURITY-AUDIT.md`). Prices: Free ₹0, Lite ₹499 a month or ₹4,999 a year, Pro ₹999 a month or ₹9,999 a year (`PLAN_PRICES` in `apps/web/src/config.ts`). The legal text is a placeholder to review before launch.

## Modes

1. **Shop mode**: public order page with menu/products, cart, WhatsApp order, UPI QR, customer database, reorder-due reminders.
2. **Service mode**: customers and machines (AC/RO/etc), service-due and AMC-expiry reminders, job list, payment dues.

**Common core**: customers, due items, one-tap WhatsApp reminders (`wa.me` links), payments/udhaar, subscription plans (Free/Lite/Pro), self-service signup.

## Stack (free tiers only)

| Part | Tech |
| --- | --- |
| `apps/web` | React, Vite, TypeScript, Tailwind CSS on Cloudflare Pages |
| `apps/api` | Hono (TypeScript) on Cloudflare Workers |
| Database, auth, files | Supabase Postgres, Auth, Storage with Row Level Security |
| CI/CD | GitHub Actions (CI and Worker deploy) |
| Repo | Monorepo with npm workspaces |

No Next.js, no custom auth, no paid services.

## Permanent rules

The full rules are in [`.kiro/steering/product.md`](.kiro/steering/product.md). Summary:

- **Money** is always integer paise. Never floats.
- **Security**
  - RLS deny-by-default on every table. A business sees only its own data.
  - Public users never query `orders` or `customers` directly.
  - Public orders go through the Worker API, which recalculates prices from the database.
  - The `service_role` key lives only in Worker/GitHub secrets, never in the frontend or git.
  - Every input is validated with Zod. Mobile: 10 digits starting 6-9. Slug: lowercase letters, numbers, hyphens, reserved words blocked.
  - Strict CORS, rate limiting, Cloudflare Turnstile on signup/login/public order, security headers including CSP.
  - Image uploads: jpg/png/webp only, max 5MB, compressed in the browser, no SVG.
- **Privacy**: customer data is never sold or shared. Reminders go only to a business's own past customers, and opt-out is respected.
- **UI**: mobile-first for cheap Android phones. Big tap targets, simple English with some Hinglish labels, fast loading, no heavy libraries.
- **Code**: simple and readable. No extra features beyond the current task.
- **Secrets**: never committed. Only `.env.example` files with placeholder names.

## Planned layout

```
apps/
  web/   # React + Vite frontend
  api/   # Hono Worker API
supabase/
  migrations/  # SQL, run in order in the Supabase SQL editor
  tests/       # database rule tests (PGlite)
docs/          # SETUP.md, SECURITY-AUDIT.md
.kiro/steering/product.md
```

## License

Not decided yet.
