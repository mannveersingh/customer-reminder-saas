# Product Rules (permanent)

Do not build features beyond the current prompt. These rules apply to every task.

## Product
A SaaS for local businesses in India with two modes:

1. **Shop mode**: public order page with menu/products, cart, WhatsApp order, UPI QR, customer database, reorder-due reminders.
2. **Service mode**: customers + machines (AC/RO/etc), service-due and AMC-expiry reminders, job list, payment dues.

**Common core**: customers, due items, one-tap WhatsApp reminders (`wa.me` links), payments/udhaar, subscription plans (Free/Lite/Pro), self-service signup.

## Stack (free tiers only)
- `apps/web`: React + Vite + TypeScript + Tailwind CSS, deployed on Cloudflare Pages.
- `apps/api`: Hono (TypeScript), deployed on Cloudflare Workers.
- Supabase: Postgres + Auth + Storage, with Row Level Security.
- GitHub Actions for CI and Worker deploy.
- Monorepo with npm workspaces.
- No Next.js. No custom auth (use Supabase Auth). No paid services.

## Brand
- Brand: LinkifyKart. Domain: linkifykart.com. Tagline: "Customer wapas, baar baar". Support: support@linkifykart.com.
- Read the app name from one config constant: `APP_NAME` in `apps/web/src/config.ts` and `apps/api/src/config.ts`. Value: `"LinkifyKart"`.
- Never hardcode a brand name anywhere else.

## Money
- Always integer paise. Never floats for money.

## Security (non-negotiable)
- RLS deny-by-default on every table.
- A business can only access its own data.
- Public users never query `orders` or `customers` tables directly.
- Public orders are created only via the Worker API, which recalculates prices from the database.
- The Supabase `service_role` key lives only in Worker/GitHub secrets. Never in the frontend or git.
- Validate every input with Zod.
  - Indian mobile: 10 digits starting 6-9.
  - Slug: lowercase letters, numbers, hyphens; reserved words blocked.
- Strict CORS.
- Rate limiting.
- Cloudflare Turnstile on signup, login, and public order.
- Security headers, including CSP.
- Image uploads: jpg/png/webp only, max 5MB, compressed in the browser, no SVG.

## Privacy
- Customer data is never sold or shared.
- Reminders go only to a business's own past customers, and opt-out is respected.

## UI
- Mobile-first. Users have cheap Android phones.
- Big tap targets, simple English with a few Hinglish labels where helpful, fast loading, no heavy libraries.

## Code and workflow
- Keep code simple and readable. No over-engineering.
- No extra features beyond the current prompt.
- After each task, list what you changed and how to test it.
- Never commit secrets. Provide `.env.example` files with placeholder names only.
