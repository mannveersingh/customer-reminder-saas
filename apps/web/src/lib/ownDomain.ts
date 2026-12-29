// The shop's link name when this page is open on the shop's own domain (www.rameshkirana.com), else
// null. The mark comes with the HTML, from apps/api/src/shopDomains.ts. There the whole app is one
// page, "/", and our order API answers under "/api" on the same address.
export const OWN_SHOP: string | null =
  typeof document === "undefined" ? null : (document.querySelector?.<HTMLMetaElement>('meta[name="shop-domain"]')?.content ?? null) || null;
