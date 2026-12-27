// The only place the app name is defined. Brand is not final.
export const APP_NAME = "Customer Reminder";

// The platform's own UPI ID, where shops pay for Lite and Pro. Set VITE_PLATFORM_UPI_ID
// (a Pages variable), so a personal UPI ID never lands in git. Empty: plan payments are off.
export const PLATFORM_UPI_ID = (import.meta.env.VITE_PLATFORM_UPI_ID ?? "").trim();

// Plan prices in paise. PLACEHOLDERS: set the real prices before launch.
export const PLAN_PRICES = {
  lite: { monthly: 19900, yearly: 199900 },
  pro: { monthly: 49900, yearly: 499900 },
} as const;
