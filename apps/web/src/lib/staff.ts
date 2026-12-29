import { ownerApi } from "./api";
import { supabase } from "./supabase";
import { must } from "./useLoad";

export type StaffRole = "manager" | "staff";
export type Role = "owner" | StaffRole;

export const ROLE_LABELS: Record<Role, string> = { owner: "Owner", manager: "Manager", staff: "Staff" };
export const ROLE_HINTS: Record<StaffRole, string> = {
  manager: "Product, rate, order, customer, reminder aur payment likhna. UPI ID, plan aur staff nahi.",
  staff: "Order dekhna aur confirm karna, saaman ka stock. Rate tabhi jab aap allow karo.",
};

export type Member = { user_id: string; email: string; role: StaffRole; created_at: string };
export type Invite = { id: string; email: string; role: StaffRole; expires_at: string };

export async function loadStaff(businessId: string) {
  const [members, invites] = await Promise.all([
    supabase.from("business_members").select("user_id, email, role, created_at").eq("business_id", businessId).order("created_at").then(must),
    supabase.from("staff_invites").select("id, email, role, expires_at").eq("business_id", businessId).order("created_at").then(must),
  ]);
  return { members: members as Member[], invites: invites as Invite[] };
}

export const inviteStaff = (businessId: string, email: string, role: StaffRole) =>
  ownerApi<{ url: string; emailed: boolean }>("/staff/invites", { business_id: businessId, email, role });

// ---- The invite link: /join#<token> ----

export type InviteInfo = { business_name: string; role: StaffRole; expired: boolean; email_hint: string };

const KEY = "invite";
const TOKEN = /^[0-9a-f]{64}$/;

// Kept on this phone until it is used, so it survives signing up and confirming the email.
export function rememberInvite(token: string) {
  try {
    if (TOKEN.test(token)) localStorage.setItem(KEY, token);
  } catch {
    // no storage: the link can be opened again after login
  }
}
export function pendingInvite(): string | null {
  try {
    const token = localStorage.getItem(KEY) ?? "";
    return TOKEN.test(token) ? token : null;
  } catch {
    return null;
  }
}
export function forgetInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing was kept
  }
}

export async function inviteInfo(token: string) {
  return must(await supabase.rpc("staff_invite_info", { p_token: token })) as InviteInfo | null;
}

// ---- The log ----

export type LogEntry = { id: string; at: string; who: string | null; action: string; entity: string; entity_id: string | null; details: Record<string, unknown> };

export async function loadActivity(businessId: string, before: string | null) {
  return must(await supabase.rpc("business_activity", { p_business_id: businessId, p_before: before })) as LogEntry[];
}
