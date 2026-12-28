// With file extension, because vite.config.ts loads this file outside the app build.
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "../config.ts";

// The browser tab title: "Privacy Policy | <app name>", or "<app name> | <tagline>" for the home page.
export function pageTitle(title?: string) {
  return title ? `${title} | ${APP_NAME}` : `${APP_NAME} | ${APP_TAGLINE}`;
}

// What vite.config.ts writes into index.html (title, description, link-preview tags), so
// WhatsApp and search engines see them without running any JavaScript.
export const HTML_META: Record<string, string> = {
  "%APP_TITLE%": pageTitle(),
  "%APP_NAME%": APP_NAME,
  "%APP_DESCRIPTION%": APP_DESCRIPTION,
};
