import { APP_NAME, DEMO_WHATSAPP_NUMBER } from "../config";
import { whatsappLink } from "./reminders";

// The landing page's "WhatsApp demo" link, or null when no valid mobile number is set.
// Accepts "9876543210", "+91 98765 43210" or "919876543210".
export function demoWhatsappLink(number = DEMO_WHATSAPP_NUMBER): string | null {
  const digits = number.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return whatsappLink(digits, `Namaste! Mujhe ${APP_NAME} ka demo dekhna hai.`);
}
