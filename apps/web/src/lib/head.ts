// The part of <head> that differs from page to page, as text. Used by the build for the public
// pages and by src/edge/worker.ts for shop pages. No imports that need a browser.
// With file extension, because vite.config.ts loads this file outside the app build.
import { APP_NAME, SITE_URL } from "../config.ts";

export type Head = {
  title: string;
  description: string;
  path: string; // "/pricing"
  image?: string; // full address; the brand picture when left out
  imageAlt?: string;
  jsonLd?: object;
  noindex?: boolean;
};

export const DEFAULT_IMAGE = `${SITE_URL}/og-default.png`;

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// JSON inside a <script> tag: "<" is written as \u003c, so no text can close the tag.
const safeJson = (value: object) => JSON.stringify(value).replace(/</g, "\\u003c");

export function headTags(h: Head): string {
  const url = `${SITE_URL}${h.path}`;
  const meta = (kind: "name" | "property", key: string, value: string) => `<meta ${kind}="${key}" content="${escapeHtml(value)}" />`;
  return [
    `<title>${escapeHtml(h.title)}</title>`,
    meta("name", "description", h.description),
    ...(h.noindex ? [meta("name", "robots", "noindex")] : [`<link rel="canonical" href="${escapeHtml(url)}" />`]),
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", APP_NAME),
    meta("property", "og:locale", "en_IN"),
    meta("property", "og:url", url),
    meta("property", "og:title", h.title),
    meta("property", "og:description", h.description),
    meta("property", "og:image", h.image ?? DEFAULT_IMAGE),
    ...(h.image ? [] : [meta("property", "og:image:width", "1200"), meta("property", "og:image:height", "630")]),
    meta("property", "og:image:alt", h.imageAlt ?? APP_NAME),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", h.title),
    meta("name", "twitter:description", h.description),
    meta("name", "twitter:image", h.image ?? DEFAULT_IMAGE),
    ...(h.jsonLd ? [`<script type="application/ld+json">${safeJson(h.jsonLd)}</script>`] : []),
  ].join("\n    ");
}

// Puts the tags between the two marks in index.html. A function as the replacement, so "$" in
// a shop's name stays a "$".
export const withHead = (html: string, h: Head) => html.replace(/<!--head-->[\s\S]*?<!--\/head-->/, () => `<!--head-->\n    ${headTags(h)}\n    <!--/head-->`);
