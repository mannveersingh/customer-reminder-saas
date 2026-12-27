import { isAuthRetryableFetchError, type AuthError, type PostgrestError } from "@supabase/supabase-js";

const NETWORK = "No internet connection. Please check and try again.";
const GENERIC = "Something went wrong. Please try again.";

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "Email or password is wrong.",
  email_not_confirmed:
    "Please confirm your email first. Open the link we emailed you. No email? Sign up again to get a new link.",
  user_already_exists: "This email already has an account. Please log in.",
  email_exists: "This email already has an account. Please log in.",
  weak_password: "This password is too easy to guess. Please use a stronger one.",
  same_password: "New password must be different from your old password.",
  captcha_failed: "Security check failed. Please try again.",
  over_request_rate_limit: "Too many tries. Please wait a few minutes and try again.",
  over_email_send_rate_limit: "Too many emails sent. Please wait a while and try again.",
  email_address_invalid: "This email address is not valid.",
  email_address_not_authorized: "We could not send an email to this address. Please try again later.",
  signup_disabled: "New signups are closed right now.",
  user_banned: "This account is blocked. Please contact support.",
  validation_failed: "Please check your details and try again.",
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
  if (error.code === "42501") return "You are not allowed to do this.";
  return GENERIC;
}
