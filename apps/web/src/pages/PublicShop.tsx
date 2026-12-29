import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useParams, useSearchParams } from "react-router-dom";
import { CopyLink } from "../components/BusinessFields";
import { ErrorBoundary } from "../components/ErrorBoundary";
import QrCode from "../components/QrCode";
import { MAX_QTY, savedPhotos, ShopAbout, ShopHeader, ShopLogo, ShopProducts, Stepper } from "../components/ShopPage";
import { SiteFooter, SiteHeader } from "../components/Site";
import { useCaptcha } from "../components/Turnstile";
import { Alert, Button, buttonClass, Card, Loading, PageError, TextArea, TextField } from "../components/ui";
import { APP_NAME, SITE_URL, SUPPORT_EMAIL } from "../config";
import { formatPaise } from "../lib/money";
import { checkOnline, payOnline } from "../lib/payOnline";
import {
  forgetRequest,
  loadPaymentState,
  loadPlacedOrder,
  loadShop,
  moveSaved,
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
import { OWN_SHOP } from "../lib/ownDomain";
import { startSecurityCheck } from "../lib/securityCheck";
import { shopDescription, shopTitle, shopUrl } from "../lib/shopHead";
import { countVisit, visitorFor } from "../lib/visits";
import { useLoad } from "../lib/useLoad";
import { usePageHead } from "../lib/usePageTitle";
import { fieldErrors, orderCustomerSchema, orderUtrSchema, type FieldErrors } from "../lib/validation";

// /s/:slug, or "/" on the shop's own domain. Open to everyone. Customers browse, fill a cart and order.
export default function PublicShop() {
  const params = useParams();
  const slug = OWN_SHOP ?? params.slug ?? "";
  const shop = useLoad(`shop:${slug}`, () => loadShop(slug));
  const found = shop.data;
  usePageHead(
    found ? shopTitle(found.business) : shop.data === null ? OWN_SHOP ? "Dukaan nahi mili" : `Dukaan nahi mili | ${APP_NAME}` : OWN_SHOP ? "Dukaan" : APP_NAME,
    found ? (found.business.list_in_search ? shopDescription({ ...found.business, products: found.products }) : undefined) : shop.data === null ? undefined : "Dukaan ka menu",
    found ? shopUrl(found.business) : OWN_SHOP ? `${window.location.origin}/` : undefined,
  );

  if (shop.loading && !shop.data) return <Loading />;
  if (shop.error && !shop.data) {
    return (
      <Frame>
        <PageError message="Dukaan ka page nahi khula. Internet check karo aur phir try karo." onRetry={shop.reload} />
      </Frame>
    );
  }
  if (!shop.data) {
    return (
      <Frame>
        <h1 className="mb-2 text-2xl font-bold">Ye dukaan nahi mili</h1>
        <p className="text-lg text-gray-700">Link check karo, ya dukaan se sahi link maango.</p>
      </Frame>
    );
  }
  // An older link of this shop (0010_staff_links.sql). Usually src/edge/worker.ts has already
  // sent the visitor on.
  if (!OWN_SHOP && shop.data.business.slug !== slug) return <Moved from={slug} to={shop.data.business.slug} />;
  return <Shop key={slug} business={shop.data.business} products={shop.data.products} reload={shop.reload} />;
}

function Moved({ from, to }: { from: string; to: string }) {
  const { search } = useLocation();
  useState(() => moveSaved(from, to)); // before the page of the new link reads the cart
  return <Navigate to={`/s/${to}${search}`} replace />;
}

// The page around a shop, in the shop's own colour. "full": the shop's profile on top and the site's footer below.
// "focus": while ordering and paying, only the shop's name, so nothing leads away.
function Frame({ business, focus = false, children }: { business?: ShopBusiness; focus?: boolean; children: ReactNode }) {
  if (business && focus) {
    return (
      <div data-theme={business.theme}>
        <header className="border-b border-gray-200">
          <div className="mx-auto flex min-h-16 max-w-2xl items-center gap-3 px-4 py-2">
            <ShopLogo name={business.name} photo={savedPhotos(business).logo} className="size-11 text-xl" />
            <h1 className="min-w-0 text-xl font-bold break-words">{business.name}</h1>
          </div>
        </header>
        <main className="mx-auto w-full max-w-2xl px-4 pt-5 pb-12">
          {children}
          {business.white_label ? (
            <PrivacyLink />
          ) : (
            <p className="mt-10 text-center text-sm text-gray-600">
              Powered by {APP_NAME} · {SUPPORT_EMAIL}
            </p>
          )}
        </main>
      </div>
    );
  }
  return (
    <div data-theme={business?.theme} className="flex min-h-dvh flex-col">
      {!business && !OWN_SHOP && <SiteHeader />}
      {business && <ShopHeader business={business} />}
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-5 pb-28">
        {children}
        {business && <ShopAbout business={business} />}
      </main>
      {business && !business.white_label && (
        <p className="border-t border-gray-200 bg-gray-50 px-4 pt-6 text-center text-base text-gray-700">
          Ye page {APP_NAME} par bana hai.{" "}
          <Link to="/" className="inline-block py-3 font-semibold text-accent underline">
            Apni dukaan bhi banao, free
          </Link>
        </p>
      )}
      {business?.white_label ? (
        <footer className="border-t border-gray-200 bg-gray-50 px-4 pb-24 text-center text-base text-gray-700">
          <p className="pt-6 break-words">
            © {new Date().getFullYear()} {business.name}
          </p>
          <PrivacyLink />
        </footer>
      ) : (
        !OWN_SHOP && <SiteFooter />
      )}
    </div>
  );
}

// A Pro shop's page doesn't show our name. Its customers can still read what happens to their data.
const PrivacyLink = () => (
  <p className="mt-2 text-center text-sm text-gray-600">
    <a href={`${SITE_URL}/privacy`} target="_blank" rel="noopener noreferrer" className="inline-block py-3 underline">
      Privacy
    </a>
  </p>
);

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
      setNotice("Cart ka kuch saaman ab nahi mil raha, isliye hata diya.");
    }
  }, [products]); // only when the product list changes

  useEffect(() => saveCart(slug, cart), [slug, cart]);

  // A moment later, so it never competes with the page itself.
  useEffect(() => {
    const timer = setTimeout(() => countVisit(business.id), 1500);
    return () => clearTimeout(timer);
  }, [business.id]);

  function setQty(id: string, qty: number) {
    if (qty > (cart[id] ?? 0)) countVisit(business.id, id);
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

  // Something in the cart: start the security check now, so checkout doesn't have to wait for it.
  const willOrder = lines.length > 0 && !placed && business.type !== "service" && business.is_open;
  useEffect(() => {
    if (willOrder) startSecurityCheck();
  }, [willOrder]);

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
        <Alert>Service ke liye WhatsApp par seedha baat karo. Apna kaam aur pata likh do.</Alert>
      </Frame>
    );
  }

  if (!business.is_open) {
    return (
      <Frame business={business}>
        <Alert tone="warning">Abhi dukaan band hai. Thodi der baad phir dekho.</Alert>
        <Button variant="secondary" onClick={reload}>
          Phir dekho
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
      <ShopProducts products={products} cart={cart} onQty={setQty} onOpen={(id) => countVisit(business.id, id)} />

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-gray-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <p key={count} className="bump min-w-0 flex-1 text-base">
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
  const [buyer, setBuyer] = useState<Buyer>(() => savedBuyer());
  const whatsapp = whatsappFallback(business, lines, buyer);
  const captcha = useCaptcha("worker", whatsapp);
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
    if (captcha.blocker) return setFailure({ status: 0, error: captcha.blocker });

    setBusy(true); // also locks the form and the quantities, so the order is what the screen shows
    const check = await captcha.getToken();
    if (!check?.token) return setBusy(false);
    const items = lines.map((l) => ({ product_id: l.product.id, qty: l.qty }));
    const cart = Object.fromEntries(items.map((i) => [i.product_id, i.qty]));
    const result = await placeOrder({
      slug: business.slug,
      request_id: requestIdFor(business.slug, cart, parsed.data),
      items,
      customer: parsed.data,
      turnstile_token: check.token,
      visitor: visitorFor(business.id) ?? undefined,
    });
    setBusy(false);
    if (result.ok) return onPlaced(result.placed);

    captcha.refresh(); // the token is used up
    setFailure(result.failure);
    if (result.failure.unavailable?.length) onUnavailable(result.failure.unavailable);
    else if (result.failure.code === "shop_closed") reload();
    else if (result.failure.code === "request_reused") forgetRequest(business.slug); // the next try sends a new one
  }

  const limitReached = failure?.code === "order_limit_reached";
  const fallback = limitReached ? whatsapp : null;
  const canRetry = failure && !limitReached && failure.code !== "shop_closed";

  return (
    <Frame business={business} focus>
      <button type="button" onClick={onBack} className="mb-3 py-3 text-base font-medium text-accent">
        ‹ Aur saaman jodo
      </button>
      <fieldset disabled={busy} className="contents">
      <Card title="Aapka order">
        <ul className="divide-y divide-gray-200">
          {lines.map(({ product, qty }) => (
            <li key={product.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
              <span className="min-w-0 flex-[1_1_8rem]">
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
        <p className="mt-1 text-sm text-gray-600">Order bhejte waqt dukaan ka sabse naya rate lagega.</p>
      </Card>

      <form onSubmit={onSubmit} noValidate>
        <h2 className="mb-1 text-lg font-bold">Aapki jaankari</h2>
        <p className="mb-4 text-sm text-gray-600">Dukaan aapko isi number par contact karegi.</p>
        <TextField label="Naam" value={buyer.name} onChange={(e) => update("name", e.target.value)} autoComplete="name" maxLength={100} error={errors.name} />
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
          label="Pata (ghar par delivery ke liye)"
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
                WhatsApp par order bhejo
              </a>
            )}
          </Alert>
        )}
        {/* After the monthly limit, trying again can't work; WhatsApp above is the way. */}
        {!fallback && (
          <Button type="submit" disabled={busy || lines.length === 0}>
            {busy
              ? captcha.checking ? "Security check ho raha hai…" : "Order bhej rahe hain…"
              : canRetry ? "Phir try karo" : `Order bhejo · ${formatPaise(total)}`}
          </Button>
        )}
      </form>
      </fieldset>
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
    <Frame business={business} focus>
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
    <Frame business={business} focus>
      <OrderPlacedTop placed={placed} />
      {upi_url || business.online_payment ? (
        <Payment business={business} placed={placed} upiUrl={upi_url} />
      ) : (
        <Alert>Is dukaan ne online payment chalu nahi kiya hai. Payment ke liye dukaan se baat karo.</Alert>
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

// Paying for the order. With the shop's own Razorpay account: "UPI / Card se pay karo", and
// Razorpay tells our server that the money arrived. Otherwise, or if that doesn't open: UPI to
// the shop's UPI ID and the UTR, which the shop checks by hand. This page only shows what the
// server knows; nothing here can mark an order as paid.
function Payment({ business, placed, upiUrl }: { business: ShopBusiness; placed: PlacedOrder; upiUrl: string | null }) {
  const { id, total_paise } = placed.order;
  const [state, setState] = useState<PaymentState | null>(null); // null: not known yet
  const [utr, setUtr] = useState("");
  const [error, setError] = useState("");
  const [onlineError, setOnlineError] = useState("");
  const [onlineOff, setOnlineOff] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "utr" | "online" | "check">("");
  const live = business.online_payment === "live" && !onlineOff;
  const testing = business.online_payment === "test" && !onlineOff;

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
    setBusy("check");
    setError("");
    const result = await check();
    setBusy("");
    if ("error" in result) setError(result.error);
  }

  async function onPayOnline() {
    if (busy) return;
    setBusy("online");
    setOnlineError("");
    setNote("");
    const buyer = savedBuyer();
    const result = await payOnline(id, buyer);
    setBusy("");
    if ("error" in result) {
      setOnlineError(result.error);
      if (result.unavailable && upiUrl) setOnlineOff(true); // UPI below takes over
      void check(); // e.g. already paid from another phone
      return;
    }
    if (result.state) setState(result.state);
    if (result.testPaid) setNote("Test payment ho gaya. Asli paisa nahi aaya, isliye order abhi unpaid hai.");
    else if (result.paid && result.state !== "verified" && result.state !== "paid") {
      saveOrder(business.slug, { ...placed, claimed: true });
      setNote("Payment ki khabar aane mein thoda time lag raha hai. Dobara pay mat karo; ek minute baad “Payment status dekho” dabao.");
    }
  }

  // After "it takes a moment": ask Razorpay again, not only our own database.
  async function onRecheck() {
    setBusy("check");
    const result = await checkOnline(id);
    setBusy("");
    if (result.state) setState(result.state);
    if (result.testPaid) setNote("Test payment ho gaya. Asli paisa nahi aaya, isliye order abhi unpaid hai.");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const parsed = orderUtrSchema.safeParse(utr);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy("utr");
    setError("");
    const result = await sendUtr(id, parsed.data);
    setBusy("");
    if ("error" in result) {
      setError(result.error);
      void check(); // e.g. already sent from another tab
      return;
    }
    setUtr("");
    setState(result.state);
    saveOrder(business.slug, { ...placed, claimed: true }); // keep this page for the shop's answer
  }

  if (state === "verified" || state === "paid") {
    return (
      <Alert tone="success">
        <strong className="block">Payment mil gaya ✓</strong> Aapka order confirm hai. Dhanyavaad!
      </Alert>
    );
  }
  if (state === "cancelled") return <Alert tone="warning">Ye order cancel ho gaya hai. Payment mat karo; koi sawal ho to dukaan se baat karo.</Alert>;
  if (state === "payment_claimed") {
    return (
      <Alert>
        <strong className="block">Payment claimed — dukaan check karke confirm karegi.</strong>
        UTR dukaan ko bhej diya. Dukaan apne bank ya UPI app mein dekhegi; tab tak kuch aur nahi karna.
        {error && <span className="mt-2 block text-red-700">{error}</span>}
        <Button variant="secondary" size="sm" className="mt-3" onClick={onCheck} disabled={busy !== ""}>
          {busy ? "Dekh rahe hain…" : "Payment status dekho"}
        </Button>
      </Alert>
    );
  }

  const upi = upiUrl && (
    <>
      <section className="mb-4 rounded-2xl border-2 border-accent p-4">
        <h3 className="text-center text-xl font-bold">Pay via UPI: {formatPaise(total_paise)}</h3>
        <p className="mt-1 mb-4 text-center text-sm text-gray-600">Paisa seedha dukaan ke UPI mein jaata hai.</p>
        <a href={upiUrl} className={buttonClass()}>
          UPI app se pay karo
        </a>
        <div className="mt-4 mb-3 flex flex-col items-center">
          {/* Without the QR code, the button and the UPI ID still work. */}
          <ErrorBoundary fallback={null}>
            <QrCode value={upiUrl} label="UPI payment QR code" />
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
        <Button type="submit" disabled={busy !== ""}>
          {busy === "utr" ? "Bhej rahe hain…" : "Maine pay kar diya"}
        </Button>
      </form>
    </>
  );

  return (
    <>
      {state === "rejected" && (
        <Alert tone="error">Dukaan ko ye payment nahi mila. UPI app mein UTR dekho aur sahi UTR phir se daalo, ya dukaan se baat karo.</Alert>
      )}
      {note && (
        <Alert tone="warning">
          {note}
          {live && (
            <Button variant="secondary" size="sm" className="mt-3" onClick={onRecheck} disabled={busy !== ""}>
              {busy ? "Dekh rahe hain…" : "Payment status dekho"}
            </Button>
          )}
        </Alert>
      )}
      {onlineError && <Alert tone="error">{onlineError}</Alert>}
      {live ? (
        <>
          <section className="mb-4 rounded-2xl border-2 border-accent p-4">
            <h3 className="text-center text-xl font-bold">Total: {formatPaise(total_paise)}</h3>
            <p className="mt-1 mb-4 text-center text-sm text-gray-600">Paisa seedha dukaan ko jaata hai. Payment turant confirm ho jaata hai.</p>
            <Button size="lg" onClick={onPayOnline} disabled={busy !== ""}>
              {busy === "online" ? "Payment khul raha hai…" : "UPI / Card se pay karo"}
            </Button>
            <p className="mt-2 text-center text-sm text-gray-600">Payment Razorpay ke surakshit page par hota hai.</p>
          </section>
          {upi && (
            <details className="rounded-2xl border border-gray-200 px-4 open:pb-4">
              <summary className="flex min-h-14 cursor-pointer items-center text-base font-semibold">Button nahi chal raha? Dukaan ki UPI ID par pay karo</summary>
              {upi}
            </details>
          )}
        </>
      ) : (
        upi
      )}
      {testing && (
        <div className="mt-4 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-amber-900">
          <p className="mb-3 text-base">
            <strong>Test mode — asli paisa nahi aayega.</strong> Ye button sirf dukaandaar ke try karne ke liye hai. Customer upar UPI se pay karein.
          </p>
          <Button variant="secondary" onClick={onPayOnline} disabled={busy !== ""}>
            {busy === "online" ? "Khul raha hai…" : "Test payment karo"}
          </Button>
        </div>
      )}
    </>
  );
}
