import { supabase } from "./supabase";
import { must } from "./useLoad";

export type JobStatus = "pending" | "done" | "cancelled";
export type JobTab = "today" | "upcoming" | "done";

export type Job = {
  id: string;
  title: string;
  scheduled_on: string | null;
  status: JobStatus;
  amount_paise: number;
  payment_status: "pending" | "paid" | "partial";
  note: string | null;
  cancel_reason: string | null;
  done_on: string | null;
  customer: { id: string; name: string; phone: string; address: string | null };
  asset: { id: string; type: string; brand: string | null; model: string | null; service_interval_days: number | null } | null;
  payments: { amount_paise: number }[];
};

export const JOB_COLUMNS =
  "id, title, scheduled_on, status, amount_paise, payment_status, note, cancel_reason, done_on, " +
  "customer:customers(id, name, phone, address), " +
  "asset:assets(id, type, brand, model, service_interval_days), payments(amount_paise)";

export function jobPaid(job: Job) {
  return job.payments.reduce((sum, p) => sum + p.amount_paise, 0);
}

function jobsQuery(businessId: string) {
  return supabase.from("jobs").select(JOB_COLUMNS, { count: "exact" }).eq("business_id", businessId);
}

// Today = pending jobs for today or earlier (late ones too). Upcoming = pending, later.
// Done = done and cancelled jobs, newest first.
export async function listJobs(businessId: string, tab: JobTab, today: string, limit: number) {
  let query = jobsQuery(businessId);
  if (tab === "today") {
    query = query.eq("status", "pending").lte("scheduled_on", today).order("scheduled_on").order("created_at");
  } else if (tab === "upcoming") {
    query = query
      .eq("status", "pending")
      .or(`scheduled_on.gt.${today},scheduled_on.is.null`)
      .order("scheduled_on", { nullsFirst: false })
      .order("created_at");
  } else {
    query = query
      .in("status", ["done", "cancelled"])
      .order("scheduled_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
  }
  const result = await query.limit(limit);
  return { rows: must(result) as unknown as Job[], total: result.count ?? 0 };
}

// A customer's jobs: open ones first (soonest first), then the rest, newest first.
export async function customerJobs(businessId: string, customerId: string) {
  const result = await jobsQuery(businessId)
    .eq("customer_id", customerId)
    .order("scheduled_on", { ascending: false, nullsFirst: false })
    .limit(30);
  const jobs = must(result) as unknown as Job[];
  const open = jobs.filter((j) => j.status === "pending").reverse();
  return [...open, ...jobs.filter((j) => j.status !== "pending")];
}

export async function getJob(businessId: string, id: string) {
  const result = await supabase.from("jobs").select(JOB_COLUMNS).eq("business_id", businessId).eq("id", id).maybeSingle();
  return must(result) as unknown as Job | null;
}

// Marks the job done and records the payment together (see complete_job in 0005_service.sql).
export async function completeJob(jobId: string, paidPaise: number, method: string | null) {
  const { data, error } = await supabase.rpc("complete_job", {
    p_job_id: jobId,
    p_paid_paise: paidPaise,
    p_method: method,
  });
  return { nextServiceOn: (data as { next_service_on: string | null } | null)?.next_service_on ?? null, error };
}
