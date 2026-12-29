import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CopyLink } from "../../components/BusinessFields";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Badge, Button, buttonClass, Card, EmptyState, Heading, Loading, PageError, TextField } from "../../components/ui";
import { APP_NAME } from "../../config";
import { effectivePlan, updateBusiness, useCurrentBusiness } from "../../lib/business";
import { dayOf, formatDay } from "../../lib/dates";
import { dbErrorMessage } from "../../lib/errors";
import { PLAN_NAMES, STAFF_LIMITS } from "../../lib/limits";
import { whatsappShare } from "../../lib/reminders";
import { inviteStaff, loadStaff, ROLE_HINTS, ROLE_LABELS, type Member, type StaffRole } from "../../lib/staff";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { fieldErrors, inviteSchema, type FieldErrors } from "../../lib/validation";
import { BackToSettings } from "./Settings";

const ROLES: StaffRole[] = ["staff", "manager"];

// The owner's page for the people who work in the shop. Every rule here is checked again by the
// database (0010_staff_links.sql).
export default function Staff() {
  const { business, setBusiness } = useCurrentBusiness();
  const confirm = useConfirm();
  const toast = useToast();
  const list = useLoad(`staff:${business.id}`, () => loadStaff(business.id));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const plan = effectivePlan(business);
  const limit = STAFF_LIMITS[plan];
  const now = new Date().toISOString();
  const members = list.data?.members ?? [];
  const invites = list.data?.invites ?? [];
  const used = members.length + invites.filter((i) => i.expires_at > now).length;

  async function save(work: PromiseLike<{ error: Parameters<typeof dbErrorMessage>[0] | null }>, done: string) {
    setBusy(true);
    setError("");
    const { error } = await work;
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    toast(done);
    list.reload();
  }

  async function remove(m: Member) {
    const ok = await confirm({
      title: `${m.email} ko hatao?`,
      message: "Inka access turant band ho jayega. Inka kiya hua kaam rahega.",
      confirmLabel: "Haan, hatao",
      danger: true,
    });
    if (ok) await save(supabase.from("business_members").delete().eq("business_id", business.id).eq("user_id", m.user_id), "Hata diya. Access band ho gaya.");
  }

  async function togglePrice() {
    setBusy(true);
    setError("");
    const { business: saved, error } = await updateBusiness(business.id, { staff_can_edit_price: !business.staff_can_edit_price });
    setBusy(false);
    if (error || !saved) return setError(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    setBusiness(saved);
  }

  return (
    <>
      <BackToSettings />
      <Heading title="Staff" hint="Kaam wale logon ko apne login se kaam karne do. UPI ID, plan aur link sirf aapke paas rahega." />
      {error && <Alert tone="error">{error}</Alert>}
      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}

      {list.data && (
        <>
          <p className="mb-4 text-base text-gray-700">
            {PLAN_NAMES[plan]} plan: {limit === 0 ? "staff ke login nahi hain" : `${limit} mein se ${used} jagah bhari`}
          </p>
          {members.length > limit && (
            <Alert tone="warning">Aapke plan mein {limit} staff ki jagah hai. Baaki logon ka access abhi band hai. Plan badhaoge to wapas chalu ho jayega.</Alert>
          )}
          {limit === 0 ? (
            <Alert>
              Staff jodne ke liye Lite ({STAFF_LIMITS.lite} staff) ya Pro ({STAFF_LIMITS.pro} staff) plan lo.
              <Link to="/dashboard/plans" className={buttonClass("primary", "mt-3")}>
                Plans dekho
              </Link>
            </Alert>
          ) : used >= limit ? (
            <Alert>
              Saari jagah bhar gayi.{" "}
              <Link to="/dashboard/plans" className="font-semibold underline">
                Plan upgrade karo
              </Link>{" "}
              ya kisi ko hatao.
            </Alert>
          ) : (
            <InviteForm businessId={business.id} shopName={business.name} onInvited={list.reload} />
          )}

          <h2 className="mb-3 text-lg font-bold">Dukaan mein kaam karne wale</h2>
          {members.length === 0 && <EmptyState title="Abhi koi staff nahi hai." />}
          <ul className="mb-6 space-y-3">
            {members.map((m, i) => (
              <li key={m.user_id} className="rounded-2xl border border-gray-200 p-4">
                <p className="text-lg font-semibold break-all">{m.email}</p>
                <p className="mb-3 text-sm text-gray-600">
                  {formatDay(dayOf(m.created_at))} se {i >= limit && <Badge tone="amber">Access band (plan)</Badge>}
                </p>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label={`${m.email} ka role`}>
                  {ROLES.map((r) => (
                    <Button
                      key={r}
                      size="sm"
                      variant={m.role === r ? "primary" : "secondary"}
                      aria-pressed={m.role === r}
                      disabled={busy}
                      onClick={() =>
                        m.role !== r && save(supabase.from("business_members").update({ role: r }).eq("business_id", business.id).eq("user_id", m.user_id), "Role badal gaya.")
                      }
                    >
                      {ROLE_LABELS[r]}
                    </Button>
                  ))}
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => remove(m)}>
                    Hatao
                  </Button>
                </div>
              </li>
            ))}
          </ul>

          {invites.length > 0 && (
            <>
              <h2 className="mb-3 text-lg font-bold">Invite bheja hai</h2>
              <ul className="mb-6 divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <span className="min-w-0">
                      <span className="block font-semibold break-all">{i.email}</span>
                      <span className="block text-sm text-gray-600">
                        {ROLE_LABELS[i.role]} · {i.expires_at > now ? `${formatDay(dayOf(i.expires_at))} tak chalega` : "Link expire ho gaya"}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => save(supabase.from("staff_invites").delete().eq("business_id", business.id).eq("id", i.id), "Invite band kar diya.")}
                      className="min-h-12 shrink-0 rounded-xl px-3 text-base font-semibold text-red-700"
                    >
                      Hatao
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          <Card title="Rate kaun badle">
            <button
              type="button"
              role="switch"
              aria-checked={business.staff_can_edit_price}
              onClick={togglePrice}
              disabled={busy}
              className="flex min-h-14 w-full items-center justify-between gap-4 rounded-xl border border-gray-300 px-4 text-left disabled:opacity-50"
            >
              <span className="text-lg font-semibold">Staff bhi rate badal sakta hai</span>
              <span className={`relative h-8 w-14 shrink-0 rounded-full ${business.staff_can_edit_price ? "bg-accent" : "bg-gray-300"}`}>
                <span className={`absolute top-1 h-6 w-6 rounded-full bg-white ${business.staff_can_edit_price ? "left-7" : "left-1"}`} />
              </span>
            </button>
            <p className="mt-2 text-sm text-gray-600">Manager hamesha rate badal sakta hai. Kisne kya badla, sab yahan dikhega:</p>
            <Link to="/dashboard/settings/activity" className={buttonClass("secondary", "mt-3")}>
              Kisne kya kiya
            </Link>
          </Card>
        </>
      )}
    </>
  );
}

function InviteForm({ businessId, shopName, onInvited }: { businessId: string; shopName: string; onInvited: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("staff");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ email: string; url: string; emailed: boolean } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    const parsed = inviteSchema.safeParse({ email, role });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const { data, error } = await inviteStaff(businessId, parsed.data.email, parsed.data.role);
    setBusy(false);
    if (error !== null) return setMessage(error);
    setSent({ email: parsed.data.email, ...data });
    setEmail("");
    onInvited();
  }

  if (sent) {
    return (
      <Card title="Invite ban gaya">
        <p className="mb-3 text-base">
          {sent.emailed ? "Email bhej diya: " : "Email nahi gaya, isliye ye link khud bhejo: "}
          <strong className="break-all">{sent.email}</strong>. Link 7 din chalega aur sirf isi email ke login se khulega.
        </p>
        <a
          href={whatsappShare(`${shopName} ne aapko ${APP_NAME} par joda hai. Is link ko kholo aur ${sent.email} se login karo: ${sent.url}`)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass("primary", "mb-3")}
        >
          WhatsApp par link bhejo
        </a>
        <CopyLink url={sent.url} />
        <Button variant="secondary" onClick={() => setSent(null)}>
          Theek hai
        </Button>
      </Card>
    );
  }

  return (
    <Card title="Naya staff jodo">
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Unka email" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} error={errors.email} />
        <fieldset className="mb-5 space-y-2">
          <legend className="mb-1 text-base font-medium">Role</legend>
          {ROLES.map((r) => (
            <label key={r} className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-3 ${role === r ? "border-accent bg-accent-soft" : "border-gray-200"}`}>
              <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="mt-1 size-5 shrink-0 accent-accent" />
              <span>
                <span className="block text-lg font-semibold">{ROLE_LABELS[r]}</span>
                <span className="block text-base text-gray-700">{ROLE_HINTS[r]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {message && <Alert tone="error">{message}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? "Bhej rahe hain…" : "Invite bhejo"}
        </Button>
      </form>
    </Card>
  );
}
