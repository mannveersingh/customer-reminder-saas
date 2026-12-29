import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { effectivePlan, publicLink, useCurrentBusiness } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { formatPaise, paiseToInput } from "../../lib/money";
import { listProducts, photoUrl, PRODUCT_LIMITS, type Product } from "../../lib/products";
import { SECTIONS } from "../../lib/sections";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { amountSchema } from "../../lib/validation";

export default function Products() {
  const { business, isOwner, manages } = useCurrentBusiness();
  const list = useLoad(`products:${business.id}`, () => listProducts(business.id));
  const [error, setError] = useState("");
  const limit = PRODUCT_LIMITS[effectivePlan(business)];
  const count = list.data?.length ?? 0;

  // Stock and rate, right from the list. The database decides what this login may change.
  async function change(product: Product, changes: Partial<Pick<Product, "is_available" | "few_left" | "price_paise" | "mrp_paise">>) {
    setError("");
    const { data, error } = await supabase.from("products").update(changes).eq("business_id", business.id).eq("id", product.id).select("id");
    if (error || data.length === 0) {
      setError(error ? dbErrorMessage(error) : "Save nahi hua. Page dobara kholo.");
      return false;
    }
    list.setData((list.data ?? []).map((p) => (p.id === product.id ? { ...p, ...changes } : p)));
    return true;
  }

  return (
    <>
      <Heading title="Products" hint={SECTIONS.products.hint} />
      {manages && (
        <Link to="/dashboard/products/new" className={buttonClass()}>
          + Product jodo
        </Link>
      )}
      <a
        href={publicLink(business.slug)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 mb-5 inline-block py-2 text-base font-medium text-accent underline"
      >
        Apna page dekho
      </a>

      {manages && limit !== null && list.data && (
        <p className="mb-3 text-sm text-gray-600">
          {limit} mein se {count} products
        </p>
      )}
      {manages && limit !== null && count >= limit && (
        <Alert tone="warning">
          Aapke plan mein {limit} products tak hain.{" "}
          {isOwner ? (
            <>
              <Link to="/dashboard/plans" className="font-semibold underline">
                Plan upgrade karo
              </Link>
              , phir aur jodo.
            </>
          ) : (
            "Owner plan upgrade kare to aur jod sakte ho."
          )}
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}
      {list.data?.length === 0 && (
        <EmptyState title="Abhi koi product nahi hai." hint="Apne products aur rate daalo, phir shop link customers ko bhejo." />
      )}

      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
          {list.data.map((p) => (
            <li key={p.id} className="p-3">
              <div className="flex items-center gap-3">
                {manages ? (
                  <Link to={`/dashboard/products/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <ProductLine product={p} />
                  </Link>
                ) : (
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <ProductLine product={p} />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => change(p, { is_available: !p.is_available })}
                  aria-label={`${p.name}: ${p.is_available ? "stock mein hai, khatam karne ke liye dabao" : "stock khatam, wapas laane ke liye dabao"}`}
                  className="min-h-12 shrink-0 rounded-xl px-2"
                >
                  {p.is_available ? <Badge tone="green">In stock</Badge> : <Badge tone="red">Out of stock</Badge>}
                </button>
              </div>
              {!manages && (
                <div className="mt-2 grid gap-2">
                  <Button size="sm" variant="secondary" aria-pressed={p.few_left} onClick={() => change(p, { few_left: !p.few_left })}>
                    {p.few_left ? "✓ Thoda bacha hai" : "Thoda bacha hai?"}
                  </Button>
                  {business.staff_can_edit_price && <RateForm key={p.price_paise} product={p} onSave={change} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ProductLine({ product: p }: { product: Product }) {
  return (
    <>
      {p.image_path ? (
        <img src={photoUrl(p.image_path)} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
      ) : (
        <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xl font-bold text-gray-500">
          {p.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0">
        <span className="block text-lg leading-snug font-semibold break-words">{p.name}</span>
        <span className="block text-base text-gray-700">
          {formatPaise(p.price_paise)}
          {p.unit ? ` / ${p.unit}` : ""}
          {p.mrp_paise && <s className="ml-2 text-gray-600">{formatPaise(p.mrp_paise)}</s>}
        </span>
        {p.category && <span className="block text-sm text-gray-600">{p.category}</span>}
        {p.few_left && <span className="block text-sm font-semibold text-amber-800">Thoda hi bacha hai</span>}
        {p.reorder_days && <span className="block text-sm text-gray-600">{p.reorder_days} din baad reorder reminder</span>}
      </span>
    </>
  );
}

// For staff, when the owner allows it: only the rate, not the whole form.
function RateForm({ product, onSave }: { product: Product; onSave: (p: Product, changes: Partial<Pick<Product, "price_paise" | "mrp_paise">>) => Promise<boolean> }) {
  const [rate, setRate] = useState(paiseToInput(product.price_paise));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = amountSchema.safeParse(rate);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError("");
    setBusy(true);
    // An old price that is no longer higher makes no offer.
    const mrp = product.mrp_paise && product.mrp_paise > parsed.data ? product.mrp_paise : null;
    await onSave(product, { price_paise: parsed.data, mrp_paise: mrp });
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="flex gap-2">
        <input
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          inputMode="decimal"
          aria-label={`${product.name} ka rate (₹)`}
          aria-invalid={error ? true : undefined}
          className="h-12 w-full min-w-0 rounded-xl border border-gray-300 px-3 text-lg outline-none focus:border-accent focus:ring-4 focus:ring-accent/20"
        />
        <button type="submit" disabled={busy || rate === paiseToInput(product.price_paise)} className="min-h-12 shrink-0 rounded-xl bg-accent px-3 text-base font-semibold text-white disabled:opacity-50">
          Rate badlo
        </button>
      </div>
      {error && <p className="mt-1 text-sm font-medium text-red-700">{error}</p>}
    </form>
  );
}
