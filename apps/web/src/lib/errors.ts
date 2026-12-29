import { isAuthRetryableFetchError, type AuthError, type PostgrestError } from "@supabase/supabase-js";

const NETWORK = "Internet nahi chal raha. Check karo aur phir try karo.";
const GENERIC = "Kuch gadbad hui. Phir try karo.";

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "Email ya password galat hai.",
  email_not_confirmed:
    "Pehle apna email confirm karo: humne jo link bheja hai use kholo. Email nahi mila? Dobara sign up karo, naya link aayega.",
  user_already_exists: "Is email ka account pehle se hai. Login karo.",
  email_exists: "Is email ka account pehle se hai. Login karo.",
  weak_password: "Ye password bahut aasaan hai. Thoda mushkil password chuno.",
  same_password: "Naya password purane se alag hona chahiye.",
  captcha_failed: "Security check pass nahi hua. Phir try karo.",
  over_request_rate_limit: "Bahut baar try ho gaya. Kuch minute ruko, phir try karo.",
  over_email_send_rate_limit: "Bahut saare email bhej diye. Thodi der baad phir try karo.",
  email_address_invalid: "Ye email sahi nahi hai.",
  email_address_not_authorized: "Is email par message nahi bhej paye. Thodi der baad try karo.",
  signup_disabled: "Abhi naye account band hain.",
  user_banned: "Ye account band hai. Support se baat karo.",
  validation_failed: "Jaankari check karo aur phir try karo.",
};

export function authErrorMessage(error: AuthError): string {
  if (isAuthRetryableFetchError(error)) return NETWORK;
  return (error.code && AUTH_MESSAGES[error.code]) || GENERIC;
}

// `overrides` maps a Postgres error code to a message for this screen,
// e.g. { "23505": "This link is already taken." }.
export function dbErrorMessage(error: PostgrestError, overrides: Record<string, string> = {}): string {
  if (!error.code) return NETWORK;
  if (overrides[error.code]) return overrides[error.code];
  if (error.code === "P0001") return error.message; // raised by our own triggers, written for users
  if (error.code === "42501") return "Aap ye nahi kar sakte.";
  return GENERIC;
}
