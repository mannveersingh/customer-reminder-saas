import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, buttonClass, EmptyState, Heading, Loading, PageError } from "../../components/ui";
import { effectivePlan, publicLink, useCurrentBusiness } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { formatPaise } from "../../lib/money";
import { listProducts, photoUrl, PRODUCT_LIMITS, type Product } from "../../lib/products";
import { SECTIONS } from "../../lib/sections";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";

export default function Products() {
  const { business } = useCurrentBusiness();
  const list = useLoad(`products:${business.id}`, () => listProducts(business.id));
  const [error, setError] = useState("");
  const limit = PRODUCT_LIMITS[effectivePlan(business)];
  const count = list.data?.length ?? 0;

  // In stock / out of stock, one tap from the list.
  async function toggleStock(product: Product) {
    setError("");
    const { error } = await supabase
      .from("products")
      .update({ is_available: !product.is_available })
      .eq("business_id", business.id)
      .eq("id", product.id);
    if (error) return setError(dbErrorMessage(error));
    list.setData((list.data ?? []).map((p) => (p.id === product.id ? { ...p, is_available: !p.is_available } : p)));
  }

  return (
    <>
      <Heading title="Products" hint={SECTIONS.products.hint} />
      <Link to="/dashboard/products/new" className={buttonClass()}>
        + Add product
      </Link>
      <a
        href={publicLink(business.slug)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 mb-5 inline-block py-2 text-base font-medium text-accent underline"
      >
        See your shop page
      </a>

      {limit !== null && list.data && (
        <p className="mb-3 text-sm text-gray-600">
          {count} of {limit} products on your plan
        </p>
      )}
      {limit !== null && count >= limit && (
        <Alert tone="warning">
          You have reached your plan's limit of {limit} products.{" "}
          <Link to="/dashboard/plans" className="font-semibold underline">
            Upgrade your plan
          </Link>{" "}
          to add more.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {!list.data && list.loading && <Loading />}
      {!list.data && list.error && <PageError message={list.error} onRetry={list.reload} />}
      {list.data?.length === 0 && (
        <EmptyState title="No products yet." hint="Apne products aur rate daalo, phir shop link customers ko bhejo." />
      )}

      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-2xl border border-gray-200">
          {list.data.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <Link to={`/dashboard/products/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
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
                  </span>
                  {p.reorder_days && <span className="block text-sm text-gray-600">Reorder after {p.reorder_days} days</span>}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => toggleStock(p)}
                aria-label={`${p.name}: ${p.is_available ? "in stock, tap to mark out of stock" : "out of stock, tap to mark in stock"}`}
                className="min-h-12 shrink-0 rounded-xl px-2"
              >
                {p.is_available ? <Badge tone="green">In stock</Badge> : <Badge tone="red">Out of stock</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
