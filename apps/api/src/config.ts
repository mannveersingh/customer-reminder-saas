// The only place the Worker's brand name is defined (the web app has its own config.ts).
export const APP_NAME = "LinkifyKart";

// In the header of the order emails. The same as in the web app's config.ts.
export const APP_TAGLINE = "Customer wapas, baar baar";

// Replies to the order emails go here.
export const SUPPORT_EMAIL = "support@linkifykart.com";

// Shops on their own domain (shopDomains.ts, docs/SETUP.md 4.14). The site's own domain; the
// addresses that shops point their domain to are <their target>.shops.<SITE_HOST>.
export const SITE_HOST = "linkifykart.com";
export const SHOPS_HOST = `shops.${SITE_HOST}`;
// Where the web app's files come from. Not SITE_HOST: a Worker on that zone would ask itself.
export const PAGES_URL = "https://customer-reminder-saas.pages.dev";
