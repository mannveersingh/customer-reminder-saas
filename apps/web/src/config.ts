// The only place the app name is defined.
export const APP_NAME = "LinkifyKart";

// Where people write for help, privacy questions and data deletion.
export const SUPPORT_EMAIL = "support@linkifykart.com";

// The site's one official address: canonical links, link previews and the sitemap use it, also
// when a page is opened on www or on the pages.dev address. No slash at the end.
export const SITE_URL = "https://linkifykart.com";

// Shops on their own domain. false until Cloudflare is set up (docs/SETUP.md 4.14) and one real
// domain works: the page /dashboard/settings/domain opens, but no menu and no plan card mentions it.
export const OWN_DOMAINS_LIVE = false;

// Used with APP_NAME for the page title, the search result text and link previews.
// No brand name in these: the build adds APP_NAME (see vite.config.ts).
export const APP_TAGLINE = "Customer wapas, baar baar";
export const APP_DESCRIPTION =
  "Apni dukaan ka order link banao, WhatsApp par bhejo, reminder se customer wapas lao. Udhaar hisaab bhi. Paisa seedha aapke bank mein. Free plan se shuru karo.";

// vite.config.ts also reads this file, outside Vite, where import.meta.env is not set.
const env: Partial<ImportMetaEnv> = import.meta.env ?? {};

// The platform's own UPI ID, where shops pay for Lite and Pro. Set VITE_PLATFORM_UPI_ID
// (a Pages variable), so a personal UPI ID never lands in git. Empty: plan payments are off.
export const PLATFORM_UPI_ID = (env.VITE_PLATFORM_UPI_ID ?? "").trim();

// The WhatsApp number behind "WhatsApp demo" on the landing page: a 10-digit Indian mobile.
// Set VITE_DEMO_WHATSAPP_NUMBER (a Pages variable), so a personal number stays out of git.
// Empty or not a mobile number: the button is hidden.
export const DEMO_WHATSAPP_NUMBER = (env.VITE_DEMO_WHATSAPP_NUMBER ?? "").trim();

// Plan prices in paise: Lite ₹499 a month or ₹4,999 a year, Pro ₹999 a month or ₹9,999 a year.
// The landing page, the Plans page, the Terms and the admin's amount check all read these.
export const PLAN_PRICES = {
  lite: { monthly: 49900, yearly: 499900 },
  pro: { monthly: 99900, yearly: 999900 },
} as const;
