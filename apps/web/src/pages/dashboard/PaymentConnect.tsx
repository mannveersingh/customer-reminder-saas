import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Badge, Button, buttonClass, Card, Heading, Loading, PageError, TextField } from "../../components/ui";
import { APP_NAME } from "../../config";
import { hasShop, useCurrentBusiness } from "../../lib/business";
import { formatTime } from "../../lib/dates";
import { activateGateway, connectGateway, disconnectGateway, gatewayKeysSchema, loadGateway, newWebhookSecret, type GatewayStatus } from "../../lib/gateway";
import { fieldErrors, type FieldErrors } from "../../lib/validation";
import { BackToSettings } from "./Settings";

const RAZORPAY = "https://dashboard.razorpay.com/";

// "Payment connect karo": the shop's own Razorpay account, step by step, no technical words
// without an explanation. The Key Secret goes to our server once and never comes back.
export default function PaymentConnect() {
  const { business } = useCurrentBusiness();
  const [status, setStatus] = useState<GatewayStatus | null>(null);
  const [problem, setProblem] = useState("");
  // Shown until this page is closed; the server never sends it again.
  const [secret, setSecret] = useState("");

  async function load() {
    setProblem("");
    const { data, error } = await loadGateway();
    if (error !== null) return setProblem(error);
    setStatus(data);
  }
  useEffect(() => void load(), []);

  function saved(next: GatewayStatus) {
    setStatus(next);
    if (next.webhook_secret) setSecret(next.webhook_secret);
  }

  return (
    <>
      <BackToSettings />
      <Heading title="Payment connect karo" hint="Customer UPI ya card se pay karega, aur order apne aap “Paid” ho jayega." />
      {!status && !problem && <Loading />}
      {problem && <PageError message={problem} onRetry={() => void load()} />}
      {status && (
        <>
          <Alert tone="success">
            <strong className="block">Paisa seedha aapke bank mein.</strong>
            Customer Razorpay par pay karta hai, aur Razorpay aapke bank account mein bhejta hai. {APP_NAME} paisa kabhi apne paas nahi rakhta. Razorpay apni fees kaat sakta hai; unki website par dekho.
          </Alert>
          {status.test && status.connected && <TestNote />}
          {!hasShop(business.type) ? (
            <Alert>Ye online orders ke liye hai. Settings mein business type “Shop” ya “Both” chuno.</Alert>
          ) : !status.available ? (
            <Alert tone="warning">
              <strong className="block">Ye suvidha abhi chalu nahi hui hai.</strong> Tab tak customer aapki UPI ID par pay karega (neeche dekho).
            </Alert>
          ) : status.active ? (
            <Connected status={status} onSaved={saved} />
          ) : (
            <Wizard status={status} secret={secret} onSaved={saved} />
          )}
          <UpiFallback active={status.active && !status.test} />
        </>
      )}
    </>
  );
}

const TestNote = () => (
  <Alert tone="warning">
    <strong>Test mode — asli paisa nahi aayega.</strong> Ye sirf try karne ke liye hai, order “Paid” nahi hoga. Asli payment ke liye Razorpay mein “Live mode” ki keys banao aur yahan dobara connect karo.
  </Alert>
);

function UpiFallback({ active }: { active: boolean }) {
  const { business } = useCurrentBusiness();
  return (
    <Card title={active ? "Doosra tareeka: UPI ID" : "Abhi customer aise pay karta hai"}>
      {business.upi_id ? (
        <p className="text-base text-gray-700">
          Customer aapki UPI ID <strong className="break-all">{business.upi_id}</strong> par QR ya button se pay karta hai aur UTR number bhejta hai. Isme payment <strong>apne aap verify nahi hota</strong>: aap bank ya UPI app mein dekh kar Verify dabate ho.
        </p>
      ) : (
        <p className="text-base text-gray-700">Aapne UPI ID nahi daali hai, isliye customer ko online pay karne ka tareeka nahi dikhta.</p>
      )}
      <Link to="/dashboard/settings" className="mt-1 inline-block py-3 text-base font-medium text-accent underline">
        {business.upi_id ? "UPI ID badlo" : "UPI ID daalo"}
      </Link>
    </Card>
  );
}

type StepProps = { number: number; title: string; done: boolean; onDone?: (done: boolean) => void; canTick?: boolean; children: ReactNode };

function Step({ number, title, done, onDone, canTick = true, children }: StepProps) {
  return (
    <section className={`mb-4 rounded-2xl border-2 p-4 ${done ? "border-accent/40 bg-accent-soft/40" : "border-gray-200"}`}>
      <h2 className="mb-3 flex items-center gap-3 text-lg font-bold">
        <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${done ? "bg-accent text-white" : "bg-gray-100 text-gray-800"}`}>{done ? "✓" : number}</span>
        <span>
          <span className="sr-only">Step {number}: </span>
          {title}
        </span>
      </h2>
      <div className="text-base text-gray-800">{children}</div>
      {onDone && (
        <label className="mt-3 flex min-h-12 items-center gap-3 rounded-xl border border-gray-300 bg-white px-4">
          <input type="checkbox" checked={done} disabled={!canTick} onChange={(e) => onDone(e.target.checked)} className="size-6 shrink-0 accent-accent" />
          <span className="text-lg font-semibold">Ho gaya</span>
        </label>
      )}
    </section>
  );
}

// Where to tap in Razorpay, drawn as text: their screens change too often for pictures.
function Path({ steps }: { steps: string[] }) {
  return (
    <p className="my-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-3 text-base font-medium">
      <span className="mb-1 block text-sm font-normal text-gray-600">Razorpay mein yahan jao:</span>
      {steps.map((step, i) => (
        <span key={step}>
          {i > 0 && <span className="text-gray-400"> › </span>}
          {step}
        </span>
      ))}
    </p>
  );
}

function CopyValue({ label, meaning, value }: { label: string; meaning: string; value: string }) {
  const [state, setState] = useState<"" | "copied" | "failed">("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
      setTimeout(() => setState(""), 2000);
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="my-3 rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-base font-semibold">{label}</p>
      <p className="mb-2 text-sm text-gray-600">{meaning}</p>
      <p className="mb-2 rounded-lg bg-gray-50 p-2 font-mono text-sm break-all select-all">{value}</p>
      <Button size="sm" variant="secondary" onClick={copy} aria-label={`${label} copy karo`}>
        {state === "copied" ? "Copy ho gaya ✓" : "Copy karo"}
      </Button>
      {state === "failed" && <p className="mt-1 text-sm">Copy nahi hua. Text ko daba kar rakho aur copy karo.</p>}
    </div>
  );
}

type SavedProps = { status: GatewayStatus; onSaved: (status: GatewayStatus) => void };

function Wizard({ status, secret, onSaved }: SavedProps & { secret: string }) {
  const toast = useToast();
  const [account, setAccount] = useState(status.connected);
  const [ticks, setTicks] = useState({ url: false, secret: false, events: false });
  const [changeKeys, setChangeKeys] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const allDone = ticks.url && ticks.secret && ticks.events;
  const connected = status.connected && !changeKeys;

  async function run(action: typeof activateGateway, done: string) {
    setBusy(true);
    setError("");
    const { data, error } = await action();
    setBusy(false);
    if (error !== null) return setError(error);
    onSaved(data);
    toast(done);
  }

  return (
    <>
      <Step number={1} title="Razorpay account banao" done={account} onDone={setAccount}>
        <p>Razorpay ek payment company hai. Wahan apna account banao ya login karo. PAN aur bank account ki jaankari Razorpay hi maangega, hum nahi.</p>
        <a href={RAZORPAY} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "mt-3")}>
          Razorpay kholo
        </a>
      </Step>

      {account && (
        <Step number={2} title="Do number copy karke yahan daalo" done={connected}>
          {connected ? (
            <>
              <p>
                Razorpay jud gaya: <strong className="break-all">{status.key_hint}</strong>
              </p>
              <button type="button" onClick={() => setChangeKeys(true)} className="mt-1 py-3 text-base font-medium text-accent underline">
                Doosri key daalo
              </button>
            </>
          ) : (
            <KeysForm
              onSaved={(next) => {
                setChangeKeys(false);
                setTicks({ url: false, secret: false, events: false });
                onSaved(next);
                toast("Razorpay jud gaya. Ab aakhri step karo.");
              }}
            />
          )}
        </Step>
      )}

      {connected && (
        <Step number={3} title="Razorpay ko hamara pata do" done={allDone}>
          <p>Isse Razorpay humein turant batayega ki paisa aa gaya, aur order apne aap “Paid” ho jayega. Razorpay mein iska naam “Webhook” hai (matlab: khabar bhejne ka pata).</p>
          <Path steps={["Account & Settings", "Webhooks", "+ Add New Webhook"]} />
          {status.webhook_url && <CopyValue label="1. Webhook URL" meaning="Khabar bhejne ka pata. “Webhook URL” wale box mein paste karo." value={status.webhook_url} />}
          <Tick checked={ticks.url} onChange={(url) => setTicks({ ...ticks, url })}>
            URL paste kar diya
          </Tick>
          {secret ? (
            <CopyValue label="2. Secret" meaning="Khabar asli hai ya nahi, ye pehchanne ka password. “Secret” wale box mein paste karo." value={secret} />
          ) : (
            <div className="my-3 rounded-xl border border-gray-200 bg-white p-3">
              <p className="text-base font-semibold">2. Secret</p>
              <p className="mb-2 text-sm text-gray-600">Suraksha ke liye purana secret dobara nahi dikhta. Naya banao aur Razorpay mein wahi daalo.</p>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(newWebhookSecret, "Naya secret ban gaya. Ise Razorpay mein daalo.")}>
                Naya secret banao
              </Button>
            </div>
          )}
          <Tick checked={ticks.secret} disabled={!secret} onChange={(value) => setTicks({ ...ticks, secret: value })}>
            Secret paste kar diya
          </Tick>
          <div className="my-3 rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-base font-semibold">3. Active Events</p>
            <p className="text-sm text-gray-600">
              Kis baat ki khabar chahiye. In dono par tick lagao: <strong>payment.captured</strong> (paisa mil gaya) aur <strong>order.paid</strong> (order ka payment poora). Phir “Create Webhook” dabao.
            </p>
          </div>
          <Tick checked={ticks.events} onChange={(events) => setTicks({ ...ticks, events })}>
            Dono par tick karke save kar diya
          </Tick>
          {error && <Alert tone="error">{error}</Alert>}
          <Button size="lg" className="mt-3" disabled={!allDone || busy} onClick={() => run(activateGateway, "Online payment chalu ho gaya!")}>
            {busy ? "Ruko…" : "Sab ho gaya, chalu karo"}
          </Button>
        </Step>
      )}
    </>
  );
}

function Tick({ checked, onChange, disabled, children }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className={`flex min-h-12 items-center gap-3 ${disabled ? "opacity-50" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="size-6 shrink-0 accent-accent" />
      <span className="text-base font-semibold">{children}</span>
    </label>
  );
}

function KeysForm({ onSaved }: { onSaved: (status: GatewayStatus) => void }) {
  const [values, setValues] = useState({ key_id: "", key_secret: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const parsed = gatewayKeysSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const { data, error } = await connectGateway(parsed.data);
    setBusy(false);
    if (error !== null) return setError(error);
    setValues({ key_id: "", key_secret: "" });
    onSaved(data);
  }

  return (
    <form onSubmit={onSubmit} noValidate autoComplete="off">
      <p>
        Razorpay aapko do cheezein deta hai: <strong>Key ID</strong> (aapki pehchaan, jaise username) aur <strong>Key Secret</strong> (jaise password). Inse hum aapki dukaan ka payment page khol paate hain.
      </p>
      <Path steps={["Account & Settings", "API Keys", "Generate Key"]} />
      <TextField
        label="Key ID"
        value={values.key_id}
        onChange={(e) => setValues({ ...values, key_id: e.target.value })}
        placeholder="rzp_live_…"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        error={errors.key_id}
      />
      <TextField
        label="Key Secret"
        type="password"
        value={values.key_secret}
        onChange={(e) => setValues({ ...values, key_secret: e.target.value })}
        autoComplete="new-password"
        hint="Ise taala laga kar (encrypted) rakha jaata hai aur dobara kisi ko nahi dikhta, aapko bhi nahi. WhatsApp par kisi ko mat bhejna."
        error={errors.key_secret}
      />
      {values.key_id.trim().startsWith("rzp_test_") && <TestNote />}
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" disabled={busy}>
        {busy ? "Razorpay se check ho raha hai…" : "Check karke jodo"}
      </Button>
    </form>
  );
}

function Connected({ status, onSaved }: SavedProps) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: typeof disconnectGateway, done: string) {
    setBusy(true);
    setError("");
    const { data, error } = await action();
    setBusy(false);
    if (error !== null) return setError(error);
    onSaved(data);
    toast(done);
  }

  async function onDisconnect() {
    const ok = await confirm({
      title: "Razorpay hatana hai?",
      message: "Customer ko online pay karne ka button nahi dikhega, sirf aapki UPI ID dikhegi. Jo customer isi waqt pay kar raha ho, uska payment Razorpay mein khud dekhna padega. Aapka Razorpay account aur purane payments waise hi rahenge.",
      confirmLabel: "Haan, hatao",
      danger: true,
    });
    if (ok) await run(disconnectGateway, "Razorpay hata diya.");
  }

  async function onRepair() {
    const ok = await confirm({
      title: "Step 3 dobara karna hai?",
      message: "Naya secret banega. Jab tak aap use Razorpay mein nahi daalte aur chalu nahi karte, tab tak online payment band rahega.",
      confirmLabel: "Haan, dobara karo",
    });
    if (ok) await run(newWebhookSecret, "Naya secret ban gaya.");
  }

  return (
    <Card title="Razorpay juda hua hai">
      <div className="mb-3 flex flex-wrap gap-2">
        <Badge tone="green">Chalu hai ✓</Badge>
        {status.test && <Badge tone="amber">Test mode</Badge>}
      </div>
      <p className="text-base">
        Key: <strong className="break-all">{status.key_hint}</strong>
      </p>
      <p className="mt-1 mb-4 text-base text-gray-700">
        {status.webhook_seen_at
          ? `Razorpay se aakhri khabar: ${formatTime(status.webhook_seen_at)}.`
          : "Razorpay se abhi koi khabar nahi aayi. Pehle payment ke baad yahan time dikhega. Payment ke baad bhi na dikhe to step 3 dobara karo."}
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-2">
        <Button variant="secondary" disabled={busy} onClick={onRepair}>
          Step 3 dobara karo
        </Button>
        <Button variant="danger" disabled={busy} onClick={onDisconnect}>
          Razorpay hatao
        </Button>
      </div>
    </Card>
  );
}
