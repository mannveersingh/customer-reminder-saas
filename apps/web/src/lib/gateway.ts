import { z } from "zod";
import { ownerApi } from "./api";

// "Payment connect karo": the shop's own Razorpay account (apps/api/src/routes/ownerPayments.ts).
export type GatewayStatus = {
  available: boolean; // our server is ready for it
  connected: boolean; // keys are saved
  active: boolean; // customers see the pay button
  test: boolean;
  key_hint: string | null;
  webhook_url: string | null;
  webhook_seen_at: string | null;
  webhook_secret?: string; // only right after connecting
};

export const loadGateway = () => ownerApi<GatewayStatus>("/payments");
export const connectGateway = (keys: { key_id: string; key_secret: string }) => ownerApi<GatewayStatus>("/payments/connect", keys);
export const newWebhookSecret = () => ownerApi<GatewayStatus>("/payments/webhook-secret", {});
export const activateGateway = () => ownerApi<GatewayStatus>("/payments/activate", {});
export const disconnectGateway = () => ownerApi<GatewayStatus>("/payments/disconnect", {});

// Same rules as the Worker, with help for the usual mistakes.
export const gatewayKeysSchema = z.object({
  key_id: z
    .string()
    .trim()
    .regex(/^rzp_(test|live)_[A-Za-z0-9]{8,40}$/, "Key ID “rzp_live_” ya “rzp_test_” se shuru hoti hai. Poori copy karke daalo."),
  key_secret: z
    .string()
    .trim()
    .refine((v) => !v.startsWith("rzp_"), "Ye Key ID hai. Yahan Key Secret daalo.")
    .pipe(z.string().regex(/^[A-Za-z0-9]{10,80}$/, "Key Secret poora nahi hai. Dobara copy karke daalo.")),
});
