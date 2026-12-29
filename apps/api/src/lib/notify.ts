import type { Context } from "hono";
import type { AppEnv, Bindings } from "../types";
import { emailConfigured, maskEmail, sendEmail } from "./email";
import { log } from "./log";
import { goesToOwner, orderEmail, type EmailKind, type EmailOrder } from "./orderEmails";
import { allowedOrigins } from "./origins";
import { callFunction } from "./supabase";

// Emails per day (India time): per shop, and for all shops together. ZeptoMail charges per
// email, so the second one limits what a flood of orders can cost. Raise it as shops are added.
export const EMAILS_PER_BUSINESS_PER_DAY = 200;
export const EMAILS_PER_DAY = 290;

// Runs after the answer has gone out, so emails never slow down or break a request.
export function inBackground(c: Context<AppEnv>, work: Promise<void>) {
  const safe = work.catch(() => log("email_failed", { reason: "unexpected" }));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    // no execution context (tests): it runs anyway
  }
}

// Sends the emails that `kinds` picks for this order. Call it only after the order or the
// payment is saved. With `owner`, does nothing unless that user owns or works in the shop.
export async function notify(
  env: Bindings,
  orderId: string,
  kinds: (o: EmailOrder) => EmailKind[],
  { owner = null }: { owner?: string | null } = {},
) {
  if (!emailConfigured(env)) return log("email_not_configured");

  const { data: order, error } = await callFunction<EmailOrder | null>(env, "order_for_email", { p_order_id: orderId, p_owner: owner });
  if (error) return log("email_failed", { reason: `db_${error.code ?? "unknown"}` });
  if (!order) return;

  const sites = allowedOrigins(env.ALLOWED_ORIGINS);
  const site = sites.find((s) => s.startsWith("https://")) ?? sites[0] ?? null;

  for (const kind of kinds(order)) {
    const to = goesToOwner(kind) ? order.owner_email : order.customer_email;
    if (!to) continue; // the customer gave no email
    const toName = goesToOwner(kind) ? order.business_name : order.customer_name;
    const facts = { kind, order: order.code, to: maskEmail(to) };

    const slot = await callFunction<{ id?: string; skip?: "duplicate" | "limit" }>(env, "begin_notification", {
      p_order_id: orderId,
      p_kind: kind,
      p_recipient_masked: facts.to,
      p_business_limit: EMAILS_PER_BUSINESS_PER_DAY,
      p_total_limit: EMAILS_PER_DAY,
    });
    if (slot.error) {
      log("email_failed", { ...facts, reason: `db_${slot.error.code ?? "unknown"}` });
      continue;
    }
    if (!slot.data.id) {
      if (slot.data.skip === "limit") log("email_skipped", { ...facts, reason: "daily_limit" });
      continue;
    }

    const result = await sendEmail(env, { to, toName, ...(!goesToOwner(kind) && order.white_label && { brand: order.business_name }), ...orderEmail(kind, order, site) });
    if (result.ok) log("email_sent", facts);
    else log("email_failed", { ...facts, reason: result.reason });
    await callFunction(env, "finish_notification", { p_id: slot.data.id, p_sent: result.ok });
  }
}
