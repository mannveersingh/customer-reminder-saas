import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Badge, Button, buttonClass, Card, Heading, Loading, PageError, TextField } from "../../components/ui";
import { CopyValue, Step } from "../../components/Wizard";
import { publicLink, useCurrentBusiness } from "../../lib/business";
import { checkDomain, connectDomain, disconnectDomain, loadDomain, type DomainStatus } from "../../lib/domain";
import { BackToSettings } from "./Settings";

const AGAIN_AFTER = 20_000; // while the certificate is being made

// "Apna domain": type it, copy one DNS record, check. The server decides everything: the plan,
// whose domain it is, and when it is live.
export default function OwnDomain() {
  const { business, setBusiness } = useCurrentBusiness();
  const [status, setStatus] = useState<DomainStatus | null>(null);
  const [problem, setProblem] = useState("");

  async function load() {
    setProblem("");
    const { data, error } = await loadDomain();
    if (error !== null) return setProblem(error);
    setStatus(data);
  }
  useEffect(() => void load(), []);

  function saved(next: DomainStatus) {
    setStatus(next);
    // Links on the other pages (poster, reminders) follow at once.
    setBusiness({ ...business, own_domain: next.status === "live" ? next.hostname : null });
  }

  return (
    <>
      <BackToSettings />
      <Heading title="Apna domain" hint="Aapki dukaan ka page aapke apne naam par, jaise www.rameshkirana.com" />
      {!status && !problem && <Loading />}
      {problem && <PageError message={problem} onRetry={() => void load()} />}
      {status &&
        (!status.available ? (
          <Alert tone="warning">
            <strong className="block">Ye suvidha abhi chalu nahi hui hai.</strong> Tab tak aapka link yahi hai: <span className="break-all">{publicLink(business.slug)}</span>
          </Alert>
        ) : (
          <>
            {!status.pro && <NeedPro status={status} />}
            {status.pro && status.status === "live" && <Live status={status} onSaved={saved} />}
            {status.pro && status.status !== "live" && <Wizard status={status} onSaved={saved} />}
            {status.hostname && <Remove status={status} onSaved={saved} />}
          </>
        ))}
    </>
  );
}

const NeedPro = ({ status }: { status: DomainStatus }) => (
  <Card title="Pro plan mein milta hai">
    <p className="mb-3 text-base text-gray-700">
      {status.hostname
        ? `Aapka Pro plan khatam ho gaya hai. ${status.hostname} kholne wale customer abhi aapke purane link par jaate hain. Pro phir lete hi domain apne aap chalu ho jayega.`
        : "Pro plan mein aapka page aapke apne domain par khulta hai, aur page par sirf aapki dukaan ka naam dikhta hai."}
    </p>
    <Link to="/dashboard/plans" className={buttonClass("primary")}>
      Pro plan dekho
    </Link>
  </Card>
);

type SavedProps = { status: DomainStatus; onSaved: (status: DomainStatus) => void };

function Wizard({ status, onSaved }: SavedProps) {
  const [change, setChange] = useState(false);
  const chosen = status.hostname !== null && !change;
  return (
    <>
      <Step number={1} title="Apna domain likho" done={chosen}>
        {chosen ? (
          <>
            <p>
              Aapka page yahan khulega: <strong className="break-words">{status.hostname}</strong>
            </p>
            {status.status === "pending" && (
              <button type="button" onClick={() => setChange(true)} className="mt-1 py-3 text-base font-medium text-accent underline">
                Domain badlo
              </button>
            )}
          </>
        ) : (
          <DomainForm
            before={status.root ?? ""}
            onSaved={(next) => {
              setChange(false);
              onSaved(next);
            }}
          />
        )}
      </Step>
      {chosen && status.record && <DnsStep status={status} />}
      {chosen && <CheckStep key={status.hostname} status={status} onSaved={onSaved} />}
    </>
  );
}

function DomainForm({ before, onSaved }: { before: string; onSaved: (status: DomainStatus) => void }) {
  const [domain, setDomain] = useState(before);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!domain.trim()) return setError("Apna domain likho, jaise rameshkirana.com");
    setError("");
    setBusy(true);
    const { data, error } = await connectDomain(domain);
    setBusy(false);
    if (error !== null) return setError(error);
    onSaved(data);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="mb-3">
        Domain matlab website ka pata. Ye pehle se khareeda hua hona chahiye, jaise GoDaddy, Hostinger ya BigRock se. Domain ka paisa unhi ko jaata hai, hum domain nahi bechte.
      </p>
      <TextField
        label="Domain"
        value={domain}
        onChange={(e) => setDomain(e.target.value)}
        placeholder="rameshkirana.com"
        inputMode="url"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        maxLength={200}
        error={error}
      />
      <Button type="submit" disabled={busy}>
        {busy ? "Ruko…" : "Aage badho"}
      </Button>
    </form>
  );
}

function DnsStep({ status }: { status: DomainStatus }) {
  const { name, value } = status.record!;
  return (
    <Step number={2} title="Ek record copy-paste karo" done={status.status === "issuing" && !status.problem}>
      <p>
        Jahan se domain khareeda hai, wahan login karo. <strong>DNS</strong> (ya “Manage DNS”, “DNS Records”) kholo aur <strong>Add record</strong> dabao. DNS matlab: domain kholne par kaunsa page aaye, uski setting.
      </p>
      <div className="my-3 rounded-xl border border-gray-200 bg-white p-3">
        <p className="text-base font-semibold">Type</p>
        <p className="text-sm text-gray-600">
          List mein se <strong>CNAME</strong> chuno.
        </p>
      </div>
      <CopyValue label="Name" meaning="“Name” ya “Host” wale box mein. Sirf itna, poora domain nahi." value={name} />
      <CopyValue label="Value" meaning="“Value”, “Target” ya “Points to” wale box mein." value={value} />
      <p>
        “{name}” naam ka koi purana record pehle se ho to use hata do. Phir naya record <strong>Save</strong> karo. Email (MX) wale records mat chhedo.
      </p>
    </Step>
  );
}

function CheckStep({ status, onSaved }: SavedProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const issuing = status.status === "issuing" && !status.problem;

  async function check() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    const { data, error } = await checkDomain();
    running.current = false;
    setBusy(false);
    if (error !== null) return setError(error);
    onSaved(data);
    if (data.status === "live") {
      toast("Badhai ho! Aapka domain chalu ho gaya.");
      window.scrollTo(0, 0);
    }
  }

  // DNS is right: only the certificate is missing, which takes a few minutes.
  const latest = useRef(check);
  latest.current = check;
  useEffect(() => {
    if (!issuing) return;
    const timer = setInterval(() => document.visibilityState === "visible" && void latest.current(), AGAIN_AFTER);
    return () => clearInterval(timer);
  }, [issuing]);

  return (
    <Step number={3} title="Check karo" done={false}>
      {issuing ? (
        <Alert tone="success">
          <strong className="block">Record sahi hai ✓</strong> Ab aapke domain ka taala (SSL, https wala) ban raha hai. Aam taur par 5-15 minute lagte hain. Ye page khula rakho, ya baad mein aa kar check karo.
        </Alert>
      ) : (
        <p className="mb-3">Record save karne ke baad ye button dabao. Naya record dikhne mein 10-15 minute lag sakte hain, kabhi kabhi kuch ghante.</p>
      )}
      <div aria-live="polite">
        {status.problem && <Alert tone="error">{status.problem}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
      </div>
      <Button size="lg" disabled={busy} onClick={() => void check()}>
        {busy ? "Check ho raha hai…" : "Check karo"}
      </Button>
      <p className="mt-3 text-sm text-gray-600">Tab tak aapka purana link waise hi chalta rahega.</p>
    </Step>
  );
}

function Live({ status, onSaved }: SavedProps) {
  const { business } = useCurrentBusiness();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const url = `https://${status.hostname}`;

  async function check() {
    setBusy(true);
    setMessage(null);
    const { data, error } = await checkDomain();
    setBusy(false);
    if (error !== null) return setMessage({ ok: false, text: error });
    onSaved(data);
    setMessage(data.problem ? { ok: false, text: data.problem } : { ok: true, text: "Sab theek chal raha hai ✓" });
  }

  return (
    <>
      <div className="mb-4 rounded-2xl border-2 border-accent/40 bg-accent-soft/40 p-5 text-center">
        <p aria-hidden="true" className="text-5xl">
          🎉
        </p>
        <h2 className="mt-2 text-2xl font-bold">Badhai ho! Aapki dukaan apne domain par hai</h2>
        <p className="mt-2 text-xl font-semibold break-all">{status.hostname}</p>
        <div className="mt-3">
          <Badge tone="green">Chalu hai ✓</Badge>
        </div>
      </div>
      <div className="mb-4 grid gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("primary")}>
          Apna page kholo
        </a>
        <Link to="/dashboard/settings/share" className={buttonClass("secondary")}>
          Naya link bhejo, naya QR poster banao
        </Link>
        <Button variant="secondary" disabled={busy} onClick={() => void check()}>
          {busy ? "Check ho raha hai…" : "Domain check karo"}
        </Button>
      </div>
      {message && <Alert tone={message.ok ? "success" : "error"}>{message.text}</Alert>}
      <Card title="Purana link bhi chalta hai">
        <p className="text-base text-gray-700">
          <span className="break-all">{publicLink(business.slug)}</span> par bhi aapka page khulta rahega. Purane poster badalne ki zaroorat nahi.
        </p>
      </Card>
      {status.record?.name === "www" && (
        <Card title={`Bina “www” ke bhi khule`}>
          <p className="text-base text-gray-700">
            Koi sirf <strong className="break-all">{status.root}</strong> likhe to bhi page khule, iske liye apni domain company mein <strong>Forwarding</strong> (ya “Redirect”) kholo aur ye pata daalo:
          </p>
          <CopyValue label="Forward to" meaning="Type poochhe to “Permanent (301)” chuno." value={url} />
        </Card>
      )}
    </>
  );
}

function Remove({ status, onSaved }: SavedProps) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onRemove() {
    const ok = await confirm({
      title: "Domain hatana hai?",
      message: (
        <>
          <strong className="break-all">{status.hostname}</strong> par aapka page nahi khulega. Jin customers ke paas ye link ya iska QR hai, wo aap tak nahi pahunchenge. Domain aapka hi rahega, aur aapka purana link chalta rahega.
        </>
      ),
      confirmLabel: "Haan, domain hatao",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    const { data, error } = await disconnectDomain();
    setBusy(false);
    if (error !== null) return setError(error);
    onSaved(data);
    toast("Domain hata diya. Ab CNAME record bhi hata sakte ho.");
  }

  return (
    <div className="mt-6">
      {error && <Alert tone="error">{error}</Alert>}
      <Button variant="danger" disabled={busy} onClick={() => void onRemove()}>
        {busy ? "Ruko…" : "Domain hatao"}
      </Button>
    </div>
  );
}
