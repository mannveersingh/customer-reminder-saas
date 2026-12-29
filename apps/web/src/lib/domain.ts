import { ownerApi } from "./api";

// "Apna domain": the shop's page on the shop's own address (apps/api/src/routes/ownerDomain.ts).
export type DomainStatus = {
  available: boolean; // our server is ready for it
  pro: boolean;
  status: "pending" | "issuing" | "live" | null;
  hostname: string | null; // "www.rameshkirana.com"
  root: string | null; // "rameshkirana.com"
  record: { name: string; value: string } | null; // the CNAME record to make
  problem: string | null; // what is wrong with the DNS, in simple words
};

export const loadDomain = () => ownerApi<DomainStatus>("/domain");
export const connectDomain = (domain: string) => ownerApi<DomainStatus>("/domain/connect", { domain });
export const checkDomain = () => ownerApi<DomainStatus>("/domain/check", {});
export const disconnectDomain = () => ownerApi<DomainStatus>("/domain/disconnect", {});
