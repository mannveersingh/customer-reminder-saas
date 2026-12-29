// With file extension, because vite.config.ts loads this file outside the app build.
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE, SITE_URL, SUPPORT_EMAIL } from "../config.ts";
import type { Head } from "./head.ts";

// The browser tab title: "Privacy Policy | <app name>", or "<app name> | <tagline>" for the home page.
export function pageTitle(title?: string) {
  return title ? `${title} | ${APP_NAME}` : `${APP_NAME} | ${APP_TAGLINE}`;
}

// The public pages: title and text for search results and link previews. The build makes one
// HTML file for each, and the sitemap lists those with `sitemap`.
export const PUBLIC_PAGES = {
  "/": { title: undefined, description: APP_DESCRIPTION, sitemap: true },
  "/pricing": {
    title: "Pricing: Free, Lite aur Pro plan",
    description: "Free plan se shuru karo, koi card nahi chahiye. Lite aur Pro mein zyada customers, products aur orders. Monthly ya yearly, 2 mahine free.",
    sitemap: true,
  },
  "/faq": {
    title: "Sawal jawab (FAQ)",
    description: "Data safe hai? Phone se chalega? Payment kaise milega? Dukaan aur service business ke aam sawalon ke seedhe jawab.",
    sitemap: true,
  },
  "/signup": {
    title: "Free account banao",
    description: "Ek minute mein apni dukaan ya service business ka free account banao: order link, WhatsApp reminders aur udhaar hisaab.",
    sitemap: true,
  },
  "/login": { title: "Login", description: `Apne ${APP_NAME} dashboard mein login karo: orders, reminders aur udhaar hisaab.`, sitemap: false },
  "/privacy": {
    title: "Privacy Policy",
    description: `${APP_NAME} kaunsa data rakhta hai, kyun, aur use kaise delete karwayein. Aapke customers ka data aapka hai.`,
    sitemap: true,
  },
  "/terms": { title: "Terms of Use", description: `${APP_NAME} use karne ke niyam: plans, payment, reminders aur zimmedari.`, sitemap: true },
} as const satisfies Record<string, { title: string | undefined; description: string; sitemap: boolean }>;

export type PublicPath = keyof typeof PUBLIC_PAGES;

export function publicHead(path: PublicPath): Head {
  const page = PUBLIC_PAGES[path];
  return {
    title: pageTitle(page.title),
    description: page.description,
    path,
    ...(path === "/" && {
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: APP_NAME,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon-512.png`,
        slogan: APP_TAGLINE,
        email: SUPPORT_EMAIL,
      },
    }),
  };
}

export const robotsTxt = () => `# Public pages: the home page, pricing, FAQ, privacy, terms and shop pages (/s/...).
# The rest needs a login, so search engines have nothing to read there.
User-agent: *
Disallow: /dashboard
Disallow: /admin
Disallow: /onboarding
Disallow: /join
Disallow: /bill/
Disallow: /reset-password

Sitemap: ${SITE_URL}/sitemap.xml
`;

export function sitemapXml(shopSlugs: string[]): string {
  const pages = Object.entries(PUBLIC_PAGES)
    .filter(([, page]) => page.sitemap)
    .map(([path]) => path);
  const shops = shopSlugs.filter((s) => /^[a-z0-9-]{3,50}$/.test(s)).map((s) => `/s/${s}`);
  const urls = [...pages, ...shops].map((path) => `  <url><loc>${SITE_URL}${path}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

// The home screen app: /manifest.webmanifest. A logged-out user is sent from the dashboard to
// the login page and back.
export const webManifest = (themeColor: string) => ({
  id: "/dashboard",
  name: APP_NAME,
  short_name: APP_NAME,
  description: APP_DESCRIPTION,
  lang: "hi-Latn",
  start_url: "/dashboard",
  scope: "/",
  display: "standalone",
  background_color: "#ffffff",
  theme_color: themeColor,
  categories: ["business", "shopping"],
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
