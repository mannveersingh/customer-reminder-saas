import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { CopyLink } from "../components/BusinessFields";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { useCaptcha } from "../components/Turnstile";
import { Alert, Badge, Button, buttonClass, Card, EmptyState, Loading, PageError, TextArea, TextField } from "../components/ui";
import UpiQr from "../components/UpiQr";
import { APP_NAME } from "../config";
import { formatPaise } from "../lib/money";
import { photoUrl } from "../lib/products";
import {
  forgetRequest,
  loadPaymentState,
  loadPlacedOrder,
  loadShop,
  ORDER_MESSAGES,
  placeOrder,
  requestIdFor,
  saveBuyer,
  saveCart,
  savedBuyer,
  savedCart,
  savedOrder,
  saveOrder,
  sendUtr,
  whatsappFallback,
  type Buyer,
  type Cart,
  type OrderFailure,
  type PaymentState,
  type PlacedOrder,
  type ShopBusiness,
  type ShopProduct,
} from "../lib/shop";
import { useLoad } from "../lib/useLoad";
import { fieldErrors, orderCustomerSchema, orderUtrSchema, type FieldErrors } from "../lib/validation";

const MAX_QTY = 99;

// /s/:slug, open to everyone. Customers browse, fill a cart and order.
export default function PublicShop() {
  const { slug = "" } = useParams();
  const shop = useLoad(`shop:${slug}`, () => loadShop(slug));

  if (shop.loading && !shop.data) return <Frame><Loading /></Frame>;
  if (shop.error && !shop.data) {
    return (
      <Frame>
        <PageError message="Could not open this shop. Please check your internet." onRetry={shop.reload} />
      </Frame>
    );
  }
  if (!shop.data) {
    return (
      <Frame>
        <h1 className="mb-2 text-2xl font-bold">Shop not found</h1>
        <p className="text-lg text-gray-700">Ye dukaan nahi mili. Please check the link.</p>
      </Frame>
    );
  }
  return <Shop key={slug} business={shop.data.business} products={shop.data.products} reload={shop.reload} />;
}

function Frame({ business, children }: { business?: ShopBusiness; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-5 pb-28">
      {business && (
        <header className="mb-5 flex items-start justify-between gap-3">
          <h1 className="text-2xl font-bold break-words">{business.name}</h1>
          {business.is_open ? <Badge tone="green">Open</Badge> : <Badge tone="red">Closed</Badge>}
        </header>
      )}
      {children}
      <p className="mt-10 text-center text-sm text-gray-600">Powered by {APP_NAME}</p>
    </main>
  );
}

type ShopProps = { business: ShopBusiness; products: ShopProduct[]; reload: () => void };

function Shop({ business, products, reload }: ShopProps) {
  const slug = business.slug;
  const [params, setParams] = useSearchParams();
  const checkout = params.get("step") === "checkout";
  const [cart, setCart] = useState<Cart>(() => savedCart(slug));
  const [placed, setPlaced] = useState<PlacedOrder | null>(() => savedOrder(slug));
  const [notice, setNotice] = useState("");

  // Keep only products the shop still lists (sold out items drop off the cart).
  useEffect(() => {
    const listed = new Set(products.map((p) => p.id));
    const gone = Object.keys(cart).filter((id) => !listed.has(id));
    if (gone.length > 0) {
      setCart((c) => Object.fromEntries(Object.entries(c).filter(([id]) => listed.has(id))));
      setNotice("Some items in your cart are not available any more, so they were taken out.");
    }
  }, [products]); // only when the product list changes

  useEffect(() => saveCart(slug, cart), [slug, cart]);

  function setQty(id: string, qty: number) {
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, MAX_QTY);
      return next;
    });
  }

  const lines = products.filter((p) => cart[p.id] > 0).map((p) => ({ product: p, qty: cart[p.id] }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((sum, l) => sum + l.product.price_paise * l.qty, 0);

  // The pay button in the customer's email: /s/<shop>?order=<id>.
  const linked = params.get("order");
  const [linkProblem, setLinkProblem] = useState(false);
  const opening = linked !== null && placed?.order.id !== linked;
  function openLinked(id: string) {
    setLinkProblem(false);
    return loadPlacedOrder(id, business).then(
      (found) => {
        if (found) {
          saveOrder(slug, found);
          setPlaced(found);
        } else setNotice("Ye order nahi mila. Link check karo ya dukaan se baat karo.");
        setParams({}, { replace: true });
      },
      () => setLinkProblem(true),
    );
  }
  useEffect(() => {
    if (opening) void openLinked(linked);
  }, [linked]); // once per link

  if (opening) {
    return (
      <Frame business={business}>
        {linkProblem ? <PageError message="Order nahi khula. Internet check karo aur phir try karo." onRetry={() => void openLinked(linked)} /> : <Loading />}
      </Frame>
    );
  }

  if (placed) {
    return (
      <OrderPlaced
        business={business}
        placed={placed}
        onDone={() => {
          saveOrder(slug, null);
          setPlaced(null);
          setParams({}, { replace: true });
        }}
      />
    );
  }

  if (business.type === "service") {
    return (
      <Frame business={business}>
        <Alert>This business doesn't take online orders.</Alert>
        {business.whatsapp_number && (
          <a href={`https://wa.me/91${business.whatsapp_number}`} target="_blank" rel="noopener noreferrer" className={buttonClass()}>
            Message on WhatsApp
          </a>
        )}
      </Frame>
    );
  }

  if (!business.is_open) {
    return (
      <Frame business={business}>
        <Alert tone="warning">Abhi dukaan band hai. The shop is closed right now, please try again later.</Alert>
        <Button variant="secondary" onClick={reload}>
          Check again
        </Button>
      </Frame>
    );
  }

  if (checkout && lines.length > 0) {
    return (
      <Checkout
        business={business}
        lines={lines}
        total={total}
        setQty={setQty}
        onBack={() => setParams({}, { replace: true })}
        onPlaced={(p) => {
          saveOrder(slug, p);
          setPlaced(p);
          setCart({});
          window.scrollTo(0, 0);
        }}
        onUnavailable={(ids) => {
          setCart((c) => Object.fromEntries(Object.entries(c).filter(([id]) => !ids.includes(id))));
          reload();
        }}
        reload={reload}
      />
    );
  }

  return (
    <Frame business={business}>
      {notice && <Alert tone="warning">{notice}</Alert>}
      {products.length === 0 ? (
        <EmptyState title="No products yet." hint="Please check again later." />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {products.map((p) => (
            <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-gray-200">
              {p.image_path ? (
                <img src={photoUrl(p.image_path)} alt="" width={480} height={480} loading="lazy" decoding="async" className="aspect-square w-full bg-gray-100 object-cover" />
              ) : (
                <div aria-hidden="true" className="flex aspect-square items-center justify-center bg-gray-100 text-4xl font-bold text-gray-400">
                  {p.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="flex flex-1 flex-col p-3">
                <p className="text-base leading-snug font-semibold break-words">{p.name}</p>
                {p.unit && <p className="text-sm text-gray-600">{p.unit}</p>}
                <p className="mt-1 text-lg font-bold">{formatPaise(p.price_paise)}</p>
                <div className="mt-auto pt-2">
                  <Stepper name={p.name} qty={cart[p.id] ?? 0} onChange={(q) => setQty(p.id, q)} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <p className="min-w-0 flex-1 text-base">
              <span className="block font-semibold">{count === 1 ? "1 item" : `${count} items`}</span>
              <span className="block text-lg font-bold">{formatPaise(total)}</span>
            </p>
            <div className="flex-1">
              <Button onClick={() => setParams({ step: "checkout" })}>Checkout →</Button>
            </div>
          </div>
        </div>
      )}
    </Frame>
  );
}

function Stepper({ name, qty, onChange }: { name: string; qty: number; onChange: (qty: number) => void }) {
  if (qty === 0) {
    return (
      <Button size="sm" onClick={() => onChange(1)} aria-label={`Add ${name}`}>
        Add
      </Button>
    );
  }
  const step = "h-12 w-12 shrink-0 rounded-xl border border-gray-300 text-2xl font-bold disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-1">
      <button type="button" className={step} onClick={() => onChange(qty - 1)} aria-label={`One less ${name}`}>
        −
      </button>
      <span className="text-lg font-bold" aria-live="polite">
        {qty}
      </span>
      <button type="button" className={step} onClick={() => onChange(qty + 1)} disabled={qty >= MAX_QTY} aria-label={`One more ${name}`}>
        +
      </button>
    </div>
  );
}

type CheckoutProps = {
  business: ShopBusiness;
  lines: { product: ShopProduct; qty: number }[];
  total: number;
  setQty: (id: string, qty: number) => void;
  onBack: () => void;
  onPlaced: (placed: PlacedOrder) => void;
  onUnavailable: (ids: string[]) => void;
  reload: () => void;
};

function Checkout({ business, lines, total, setQty, onBack, onPlaced, onUnavailable, reload }: CheckoutProps) {
  const captcha = useCaptcha("worker");
  const [buyer, setBuyer] = useState<Buyer>(() => savedBuyer());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<OrderFailure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => saveBuyer(buyer), [buyer]);

  function update(field: keyof Buyer, value: string) {
    setBuyer((b) => ({ ...b, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" })); // the customer is fixing it
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setFailure(null);
    const parsed = orderCustomerSchema.safeParse(buyer);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    // The button stays off until the security check gives a token. This covers Enter in a field.
    const token = captcha.token;
    if (!token) {
      const why = captcha.status === "failed" && captcha.blocker ? captcha.blocker : ORDER_MESSAGES.checkPending;
      return setFailure({ status: 0, error: why });
    }

    setBusy(true);
    captcha.reset(); // a token works once: from here on, the next try waits for a new one
    const items = lines.map((l) => ({ product_id: l.product.id, qty: l.qty }));
    const cart = Object.fromEntries(items.map((i) => [i.product_id, i.qty]));
    const result = await placeOrder({
      slug: business.slug,
      request_id: requestIdFor(business.slug, cart, parsed.data),
      items,
      customer: parsed.data,
      turnstile_token: token,
    });
    setBusy(false);
    if (result.ok) return onPlaced(result.placed);

    setFailure(result.failure);
    if (result.failure.unavailable?.length) onUnavailable(result.failure.unavailable);
    else if (result.failure.code === "shop_closed") reload();
    else if (result.failure.code === "request_reused") forgetRequest(business.slug); // "Try again" sends a new one
  }

  const limitReached = failure?.code === "order_limit_reached";
  const fallback = limitReached ? whatsappFallback(business, lines, buyer) : null;
  const canRetry = failure && !limitReached && failure.code !== "shop_closed";

  return (
    <Frame business={business}>
      <button type="button" onClick={onBack} className="mb-3 py-2 text-base font-medium text-accent">
        ‹ Add more items
      </button>
      <Card title="Your order">
        <ul className="divide-y divide-gray-200">
          {lines.map(({ product, qty }) => (
            <li key={product.id} className="flex items-center justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block font-semibold break-words">{product.name}</span>
                <span className="block text-sm text-gray-600">
                  {formatPaise(product.price_paise)}
                  {product.unit ? ` / ${product.unit}` : ""} · {formatPaise(product.price_paise * qty)}
                </span>
              </span>
              <span className="w-36 shrink-0">
                <Stepper name={product.name} qty={qty} onChange={(q) => setQty(product.id, q)} />
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between border-t border-gray-200 pt-3 text-lg font-bold">
          <span>Total</span>
          <span>{formatPaise(total)}</span>
        </p>
        <p className="mt-1 text-sm text-gray-600">The shop's prices are checked again when you order.</p>
      </Card>

      <form onSubmit={onSubmit} noValidate>
        <h2 className="mb-1 text-lg font-bold">Your details</h2>
        <p className="mb-4 text-sm text-gray-600">Dukaan aapko isi number par contact karegi.</p>
        <TextField label="Name" value={buyer.name} onChange={(e) => update("name", e.target.value)} autoComplete="name" maxLength={100} error={errors.name} />
        <TextField
          label="Mobile number"
          prefix="+91"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={buyer.phone}
          onChange={(e) => update("phone", e.target.value)}
          error={errors.phone}
        />
        <TextArea
          label="Address (for home delivery)"
          value={buyer.address}
          onChange={(e) => update("address", e.target.value)}
          autoComplete="street-address"
          maxLength={500}
          error={errors.address}
        />
        <TextField
          label="Email (order ki jaankari ke liye, optional)"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
          value={buyer.email ?? ""}
          onChange={(e) => update("email", e.target.value)}
          error={errors.email}
        />
        {captcha.widget}
        {failure && (
          <Alert tone="error">
            {failure.error}
            {fallback && (
              <a href={fallback} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "mt-3")}>
                Send order on WhatsApp
              </a>
            )}
          </Alert>
        )}
        {/* After the monthly limit, trying again can't work; WhatsApp above is the way. */}
        {!fallback && (
          <Button type="submit" disabled={busy || lines.length === 0 || captcha.waitText !== null}>
            {busy
              ? "Placing order…"
              : (captcha.waitText ?? (canRetry ? "Try again" : `Place order · ${formatPaise(total)}`))}
          </Button>
        )}
      </form>
    </Frame>
  );
}

type OrderPlacedProps = { business: ShopBusiness; placed: PlacedOrder; onDone: () => void };

// The success screen. If a part of it fails, a simpler one with the same facts takes over.
export function OrderPlaced(props: OrderPlacedProps) {
  return (
    <ErrorBoundary fallback={<OrderPlacedSimple {...props} />}>
      <OrderPlacedFull {...props} />
    </ErrorBoundary>
  );
}

function OrderPlacedTop({ placed }: { placed: PlacedOrder }) {
  return (
    <div className="mb-5 text-center">
      <p aria-hidden="true" className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-4xl text-accent">
        ✓
      </p>
      <h2 className="text-2xl font-bold">Order bhej diya!</h2>
      <p className="mt-1 text-lg">
        Order #{placed.order.code} · <strong>{formatPaise(placed.order.total_paise)}</strong>
      </p>
      <p className="mt-1 text-sm text-gray-600">Dukaan aapka order confirm karegi.</p>
    </div>
  );
}

function OrderPlacedLinks({ placed, onDone }: OrderPlacedProps) {
  return (
    <div className="mt-5 space-y-3">
      {placed.whatsapp_url && (
        <a href={placed.whatsapp_url} target="_blank" rel="noopener noreferrer" className={buttonClass(placed.upi_url ? "secondary" : "primary")}>
          WhatsApp par dukaan ko bhejo
        </a>
      )}
      <Button variant="secondary" onClick={onDone}>
        Kuch aur order karo
      </Button>
    </div>
  );
}

export function OrderPlacedSimple(props: OrderPlacedProps) {
  const { business, placed } = props;
  return (
    <Frame business={business}>
      <OrderPlacedTop placed={placed} />
      <Alert tone="warning">
        Page ka kuch hissa nahi khula, par aapka order ho gaya hai. Dobara order mat karo. Payment page ke liye page reload karo.
        {placed.upi_url && business.upi_id && (
          <>
            {" "}
            Dukaan ki UPI ID: <strong className="break-all select-all">{business.upi_id}</strong>
          </>
        )}
      </Alert>
      <Button onClick={() => window.location.reload()}>Page reload karo</Button>
      <OrderPlacedLinks {...props} />
    </Frame>
  );
}

function OrderPlacedFull(props: OrderPlacedProps) {
  const { business, placed } = props;
  const { order, upi_url } = placed;
  return (
    <Frame business={business}>
      <OrderPlacedTop placed={placed} />
      {upi_url ? (
        <UpiPayment business={business} placed={placed} upiUrl={upi_url} />
      ) : (
        <Alert>Is dukaan ne online payment ke liye UPI ID nahi di hai. Payment ke liye dukaan se baat karo.</Alert>
      )}

      <div className="mt-6">
        <Card title="Aapka order">
          <ul className="space-y-1 text-base">
            {order.items.map((item, i) => (
              <li key={i} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">
                  {item.name} × {item.qty}
                </span>
                <span>{formatPaise(item.line_paise)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex justify-between border-t border-gray-200 pt-2 text-lg font-bold">
            <span>Total</span>
            <span>{formatPaise(order.total_paise)}</span>
          </p>
        </Card>
      </div>
      <OrderPlacedLinks {...props} />
    </Frame>
  );
}

// Pay by UPI, then send the UTR. The app can't see the shop's bank account, so it never says
// "paid" by itself: the shop checks and decides, and this page shows what it decided.
function UpiPayment({ business, placed, upiUrl }: { business: ShopBusiness; placed: PlacedOrder; upiUrl: string }) {
  const { id, total_paise } = placed.order;
  const [state, setState] = useState<PaymentState | null>(null); // null: not known yet
  const [utr, setUtr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function check() {
    const result = await loadPaymentState(id);
    if ("state" in result) setState(result.state);
    return result;
  }

  // Now, and whenever the customer comes back to this page (e.g. from the UPI app).
  useEffect(() => {
    void check();
    const onShow = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [id]);

  async function onCheck() {
    setBusy(true);
    setError("");
    const result = await check();
    setBusy(false);
    if ("error" in result) setError(result.error);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parsed = orderUtrSchema.safeParse(utr);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError("");
    const result = await sendUtr(id, parsed.data);
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      void check(); // e.g. already sent from another tab
      return;
    }
    setUtr("");
    setState(result.state);
    saveOrder(business.slug, { ...placed, claimed: true }); // keep this page for the shop's answer
  }

  if (state === "verified" || state === "paid") return <Alert tone="success">Payment mil gaya. Dukaan ne confirm kar diya.</Alert>;
  if (state === "cancelled") return <Alert tone="warning">Ye order cancel ho gaya hai. Payment mat karo; koi sawal ho to dukaan se baat karo.</Alert>;
  if (state === "payment_claimed") {
    return (
      <Alert>
        <strong className="block">Payment claimed — dukaan check karke confirm karegi.</strong>
        UTR dukaan ko bhej diya. Dukaan apne bank ya UPI app mein dekhegi; tab tak kuch aur nahi karna.
        {error && <span className="mt-2 block text-red-700">{error}</span>}
        <Button variant="secondary" size="sm" className="mt-3" onClick={onCheck} disabled={busy}>
          {busy ? "Dekh rahe hain…" : "Payment status dekho"}
        </Button>
      </Alert>
    );
  }

  return (
    <>
      {state === "rejected" && (
        <Alert tone="error">Dukaan ko ye payment nahi mila. UPI app mein UTR dekho aur sahi UTR phir se daalo, ya dukaan se baat karo.</Alert>
      )}
      <section className="mb-4 rounded-2xl border-2 border-accent p-4">
        <h3 className="text-center text-xl font-bold">Pay via UPI: {formatPaise(total_paise)}</h3>
        <p className="mt-1 mb-4 text-center text-sm text-gray-600">Paisa seedha dukaan ke UPI mein jaata hai.</p>
        <a href={upiUrl} className={buttonClass()}>
          UPI app se pay karo
        </a>
        <div className="mt-4 mb-3 flex flex-col items-center">
          {/* Without the QR code, the button and the UPI ID still work. */}
          <ErrorBoundary fallback={null}>
            <UpiQr value={upiUrl} />
          </ErrorBoundary>
          <p className="mt-2 text-center text-sm text-gray-600">Ya kisi bhi UPI app se ye QR scan karo, ya is UPI ID par bhejo:</p>
        </div>
        {business.upi_id && <CopyLink url={business.upi_id} what="UPI ID" />}
      </section>
      <form onSubmit={onSubmit} noValidate className="rounded-2xl border-2 border-accent p-4">
        <h3 className="mb-3 text-lg font-bold">Pay kar diya? UTR yahan daalo</h3>
        <TextField
          label="UTR / transaction ID daalo"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={40}
          placeholder="e.g. 412345678901"
          value={utr}
          onChange={(e) => {
            setUtr(e.target.value);
            setError("");
          }}
          hint="Payment ke baad UPI app mein 12 digit ka UTR / Ref No. milega. Payment apne aap verify nahi hota: dukaan ise dekh kar confirm karegi."
          error={error}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Bhej rahe hain…" : "Maine pay kar diya"}
        </Button>
      </form>
    </>
  );
}
