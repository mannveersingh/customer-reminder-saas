import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, buttonClass, Heading, Loading, PageError, Screen } from "../components/ui";
import { logout, useAuth } from "../lib/auth";
import { dbErrorMessage } from "../lib/errors";
import { pageTitle } from "../lib/meta";
import { forgetInvite, inviteInfo, pendingInvite, rememberInvite, ROLE_HINTS, ROLE_LABELS } from "../lib/staff";
import { supabase } from "../lib/supabase";
import { useLoad } from "../lib/useLoad";
import { usePageHead } from "../lib/usePageTitle";

// /join#<token>: the link from a staff invite. The token is kept on this phone while the person
// logs in or makes an account, and taken out of the address bar.
export default function Join() {
  usePageHead(pageTitle("Dukaan se judo"));
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [token] = useState(() => {
    rememberInvite(hash.slice(1));
    return /^[0-9a-f]{64}$/.test(hash.slice(1)) ? hash.slice(1) : pendingInvite();
  });
  useEffect(() => {
    if (hash) navigate("/join", { replace: true });
  }, [hash]);
  const info = useLoad(`invite:${token ? "1" : "0"}`, () => (token ? inviteInfo(token) : Promise.resolve(null)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function later() {
    forgetInvite();
    navigate(session ? "/dashboard" : "/", { replace: true });
  }

  async function join() {
    setBusy(true);
    setError("");
    const { data, error } = await supabase.rpc("accept_staff_invite", { p_token: token });
    setBusy(false);
    if (error) return setError(dbErrorMessage(error));
    forgetInvite();
    try {
      if (session) localStorage.setItem(`shop-open:${session.user.id}`, data as string); // this shop opens first
    } catch {
      // the shop can still be chosen at the top of the dashboard
    }
    navigate("/dashboard", { replace: true });
  }

  if (loading || (info.loading && info.data === undefined)) return <Loading />;
  return (
    <Screen>
      {info.error ? (
        <>
          <PageError message={info.error} onRetry={info.reload} />
          <Button variant="secondary" className="mt-3" onClick={later}>
            Abhi nahi
          </Button>
        </>
      ) : !info.data || info.data.expired ? (
        <>
          <Heading title="Ye invite link ab kaam nahi karta" hint="Link purana ho gaya ya use ho chuka hai. Dukaan ke owner se naya link maango." />
          <Button variant="secondary" onClick={later}>
            Theek hai
          </Button>
        </>
      ) : (
        <>
          <Heading title={`${info.data.business_name} se judo`} hint={`Aapko ${ROLE_LABELS[info.data.role]} banaya gaya hai.`} />
          <p className="mb-5 text-base text-gray-700">{ROLE_HINTS[info.data.role]}</p>
          {error && <Alert tone="error">{error}</Alert>}
          {session ? (
            <div className="space-y-3">
              <p className="text-base break-all">
                Aap <strong>{session.user.email}</strong> se login ho. Invite <strong>{info.data.email_hint}</strong> ke liye hai.
              </p>
              <Button onClick={join} disabled={busy}>
                {busy ? "Jud rahe hain…" : "Haan, judna hai"}
              </Button>
              <Button variant="secondary" onClick={() => logout()}>
                Dusre email se login karo
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-base">
                Usi email se login karo jis par invite aaya: <strong className="break-all">{info.data.email_hint}</strong>
              </p>
              <Link to="/login" state={{ from: "/join" }} className={buttonClass()}>
                Login karo
              </Link>
              <Link to="/signup" className={buttonClass("secondary")}>
                Naya account banao, free
              </Link>
            </div>
          )}
          <button type="button" onClick={later} className="mt-4 min-h-12 w-full text-base font-medium text-gray-700 underline">
            Nahi judna
          </button>
        </>
      )}
    </Screen>
  );
}
