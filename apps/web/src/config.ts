// The only place the app name is defined. Brand is not final.
export const APP_NAME = "Customer Reminder";

// Where people write for help, privacy questions and data deletion.
export const SUPPORT_EMAIL = "mannveer.com@gmail.com";

// Used with APP_NAME for the page title, the search result text and link previews.
// No brand name in these: the build adds APP_NAME (see vite.config.ts).
export const APP_TAGLINE = "Customer ko wapas lao, bina bhoole";
export const APP_DESCRIPTION =
  "Due reminders, order link aur udhaar hisaab: dukaan aur service business ke liye sab ek jagah. One-tap WhatsApp reminders. Free plan se shuru karo.";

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
