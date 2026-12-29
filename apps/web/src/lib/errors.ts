import { isAuthRetryableFetchError, type AuthError, type PostgrestError } from "@supabase/supabase-js";

const NETWORK = "Internet nahi chal raha. Check karo aur phir try karo.";
const GENERIC = "Kuch gadbad hui. Phir try karo.";

// Why a request failed, so that the message names the real cause.
// setup: the database doesn't have a table, column or function of this app version yet (a file in
// supabase/migrations has not been run).
export type Problem = "offline" | "blocked" | "setup" | "login" | "denied" | "server" | "other";

export const PROBLEM_MESSAGES: Record<Problem, string> = {
  offline: NETWORK,
  blocked: "Server tak nahi pahunch paye. Internet dekho. Brave ya ad blocker use karte ho to is site ke liye Shields / blocker band karo.",
  setup: "Database update baaki hai, isliye ye hissa abhi band hai. Aapka data safe hai.",
  login: "Login ka time khatam ho gaya. Logout karke dobara login karo.",
  denied: "Aap ye nahi kar sakte.",
  server: "Hamare server mein abhi dikkat hai. Aapka internet theek hai. Thodi der baad try karo.",
  other: GENERIC,
};

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

export function problemOf(error: unknown): Problem {
  const { code = "", message = "" } = (error && typeof error === "object" ? error : {}) as { code?: string; message?: string };
  if (!code) {
    if (!/fetch|network|load failed|abort|timed? ?out/i.test(message)) return message ? "server" : "other"; // e.g. an error page instead of an answer
    return online() ? "blocked" : "offline";
  }
  if (/^(PGRST20[0-5]|42P01|42703|42883)$/.test(code)) return "setup";
  if (/^PGRST30\d$/.test(code)) return "login";
  if (code === "42501") return "denied";
  if (/^(PGRST00\d|08|53|57|58|XX)/.test(code)) return "server";
  return "other";
}

// The short code shown under a message and written to the console, e.g. "PGRST202".
export const problemCode = (error: unknown) => String((error as { code?: unknown } | null)?.code || problemOf(error)).slice(0, 20);

// The real cause, for whoever looks into it. Only the code, and for a missing part of the database
// its name: other database messages can hold a customer's data.
export function logProblem(where: string, error: unknown) {
  const kind = problemOf(error);
  console.error(`[${where}] ${kind} ${problemCode(error)}`, kind === "setup" ? String((error as { message?: string }).message) : "");
}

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
  if (error.code && overrides[error.code]) return overrides[error.code];
  if (error.code === "P0001") return error.message; // raised by our own triggers, written for users
  return PROBLEM_MESSAGES[problemOf(error)];
}
