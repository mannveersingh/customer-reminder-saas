import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useConfirm } from "../../components/Confirm";
import { useToast } from "../../components/Toast";
import { Alert, Button, buttonClass, Heading, Loading, PageError, TextField } from "../../components/ui";
import { useCurrentBusiness } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { paiseToInput } from "../../lib/money";
import { checkPhoto, preparePhoto, type PreparedPhoto } from "../../lib/images";
import { getProduct, listProducts, photoUrl, PRODUCT_COLUMNS, removePhoto, uploadErrorMessage, uploadPhoto, type Product } from "../../lib/products";
import { supabase } from "../../lib/supabase";
import { useLoad } from "../../lib/useLoad";
import { fieldErrors, productSchema, type FieldErrors } from "../../lib/validation";

// /dashboard/products/new and /dashboard/products/:id
export default function ProductFormPage() {
  const { id } = useParams();
  const { business } = useCurrentBusiness();
  const existing = useLoad(`product:${business.id}:${id ?? "new"}`, () =>
    id ? getProduct(business.id, id) : Promise.resolve(null),
  );
  if (existing.loading && !existing.data) return <Loading />;
  if (existing.error) return <PageError message={existing.error} onRetry={existing.reload} />;
  if (id && !existing.data) {
    return (
      <>
        <Heading title="Product nahi mila" hint="Ye product nahi mila." />
        <Link to="/dashboard/products" className="font-medium text-accent underline">
          Products par jao
        </Link>
      </>
    );
  }
  return <ProductForm key={id ?? "new"} product={existing.data ?? null} />;
}

const FOOD = [["", "Nahi"], ["veg", "Veg"], ["nonveg", "Non-veg"]] as const;

// Shown under the form when the plan's product limit stops a save.
function limitMessage(text: string): ReactNode {
  return (
    <>
      {text}{" "}
      <Link to="/dashboard/plans" className="font-semibold underline">
        See plans
      </Link>
    </>
  );
}

function ProductForm({ product }: { product: Product | null }) {
  const { business } = useCurrentBusiness();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const [values, setValues] = useState({
    name: product?.name ?? "",
    price: product ? paiseToInput(product.price_paise) : "",
    unit: product?.unit ?? "",
    reorder_days: product?.reorder_days ? String(product.reorder_days) : "",
    sort_order: product ? String(product.sort_order) : "0",
    is_available: product?.is_available ?? true,
    mrp: product?.mrp_paise ? paiseToInput(product.mrp_paise) : "",
    category: product?.category ?? "",
    food_type: product?.food_type ?? "",
    few_left: product?.few_left ?? false,
  });
  // Categories already used in this shop, so "Atta" and "atta " don't become two.
  const others = useLoad(`categories:${business.id}`, () => listProducts(business.id));
  const categories = [...new Set((others.data ?? []).map((p) => p.category).filter((c): c is string => Boolean(c)))].sort();
  const [photo, setPhoto] = useState<{ prepared: PreparedPhoto; preview: string } | null>(null);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [photoState, setPhotoState] = useState<"idle" | "working">("idle");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<ReactNode>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function update<K extends keyof typeof values>(field: K, value: (typeof values)[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field === "price" ? "price_paise" : field === "mrp" ? "mrp_paise" : field]: "" }));
  }

  async function onPhoto(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrors((errs) => ({ ...errs, photo: "" }));
    const problem = await checkPhoto(file);
    if (problem) return setErrors((errs) => ({ ...errs, photo: problem }));
    setPhotoState("working");
    try {
      const prepared = await preparePhoto(file);
      setPhoto({ prepared, preview: URL.createObjectURL(prepared.main) });
      setDropPhoto(false);
    } catch {
      setErrors((errs) => ({ ...errs, photo: "Ye photo nahi khuli. Koi aur photo chuno." }));
    }
    setPhotoState("idle");
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const parsed = productSchema.safeParse({ ...values, price_paise: values.price, mrp_paise: values.mrp });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);

    // New photo first, so the product never points at a file that isn't there.
    let imagePath = dropPhoto ? null : (product?.image_path ?? null);
    if (photo) {
      const uploaded = await uploadPhoto(business.id, photo.prepared);
      if (uploaded.error || !uploaded.path) {
        setBusy(false);
        return setFormError(uploadErrorMessage(uploaded.error));
      }
      imagePath = uploaded.path;
    }

    const row = { ...parsed.data, image_path: imagePath };
    const query = product
      ? supabase.from("products").update(row).eq("business_id", business.id).eq("id", product.id)
      : supabase.from("products").insert({ business_id: business.id, ...row });
    const { error } = await query.select(PRODUCT_COLUMNS).single();
    setBusy(false);

    if (error) {
      if (photo) await removePhoto(imagePath);
      const message = dbErrorMessage(error);
      return setFormError(message.startsWith("Plan limit reached") ? limitMessage(message) : message);
    }
    if (product?.image_path && product.image_path !== imagePath) await removePhoto(product.image_path);
    toast(product ? "Product saved." : "Product added.");
    navigate("/dashboard/products");
  }

  async function onDelete() {
    if (!product) return;
    const ok = await confirm({ title: `Delete ${product.name}?`, message: "This cannot be undone.", confirmLabel: "Haan, delete karo", danger: true });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.from("products").delete().eq("business_id", business.id).eq("id", product.id);
    setBusy(false);
    if (error) return setFormError(dbErrorMessage(error));
    await removePhoto(product.image_path);
    toast(`${product.name} deleted.`);
    navigate("/dashboard/products", { replace: true });
  }

  const shownPhoto = photo?.preview ?? (product?.image_path && !dropPhoto ? photoUrl(product.image_path, "full") : null);

  return (
    <>
      <Link to="/dashboard/products" className="mb-3 inline-block py-2 text-base font-medium text-accent">
        ‹ Products
      </Link>
      <Heading title={product ? "Product badlo" : "Product jodo"} hint="Naam, rate aur photo daalo." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Name" value={values.name} onChange={(e) => update("name", e.target.value)} maxLength={100} placeholder="e.g. Atta 5 kg" error={errors.name} />
        <TextField
          label="Price"
          prefix="₹"
          inputMode="decimal"
          value={values.price}
          onChange={(e) => update("price", e.target.value)}
          placeholder="250"
          error={errors.price_paise}
        />
        <TextField
          label="Purana rate / MRP (optional)"
          prefix="₹"
          inputMode="decimal"
          value={values.mrp}
          onChange={(e) => update("mrp", e.target.value)}
          placeholder="300"
          hint="Offer dikhane ke liye: ye rate kata hua dikhega. Sirf asli purana rate daalo."
          error={errors.mrp_paise}
        />
        <TextField
          label="Category (optional)"
          list="product-categories"
          value={values.category}
          onChange={(e) => update("category", e.target.value)}
          maxLength={40}
          placeholder="Atta aur dal, Snacks, Dairy"
          hint="Customer category dabakar saaman dhundh payega."
          error={errors.category}
        />
        <datalist id="product-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <TextField
          label="Unit (optional)"
          value={values.unit}
          onChange={(e) => update("unit", e.target.value)}
          maxLength={20}
          placeholder="kg, packet, litre, piece"
          error={errors.unit}
        />
        <TextField
          label="Kitne din mein khatam hota hai? (optional)"
          inputMode="numeric"
          value={values.reorder_days}
          onChange={(e) => update("reorder_days", e.target.value)}
          placeholder="30"
          hint="Order ke itne din baad customer ka reorder reminder banega."
          error={errors.reorder_days}
        />
        <TextField
          label="List mein number"
          inputMode="numeric"
          value={values.sort_order}
          onChange={(e) => update("sort_order", e.target.value)}
          hint="Chhota number pehle dikhega."
          error={errors.sort_order}
        />

        <fieldset className="mb-5">
          <legend className="mb-1 text-base font-medium">Khane ka saaman hai? (optional)</legend>
          <div className="grid grid-cols-3 gap-2">
            {FOOD.map(([value, label]) => (
              <Button key={label} size="sm" variant={values.food_type === value ? "primary" : "secondary"} aria-pressed={values.food_type === value} onClick={() => update("food_type", value)}>
                {label}
              </Button>
            ))}
          </div>
        </fieldset>

        <label className="mb-5 flex cursor-pointer items-center gap-3 rounded-xl border border-gray-300 p-4">
          <input
            type="checkbox"
            checked={values.is_available}
            onChange={(e) => update("is_available", e.target.checked)}
            className="h-6 w-6 shrink-0 accent-accent"
          />
          <span>
            <span className="block text-lg font-semibold">In stock</span>
            <span className="block text-sm text-gray-600">Tick hatao to dukaan ke page par nahi dikhega.</span>
          </span>
        </label>

        <label className="mb-5 flex cursor-pointer items-center gap-3 rounded-xl border border-gray-300 p-4">
          <input type="checkbox" checked={values.few_left} onChange={(e) => update("few_left", e.target.checked)} className="h-6 w-6 shrink-0 accent-accent" />
          <span>
            <span className="block text-lg font-semibold">Thoda hi bacha hai</span>
            <span className="block text-sm text-gray-600">Dukaan ke page par “Thoda hi bacha hai” dikhega.</span>
          </span>
        </label>

        <div className="mb-6">
          <p className="mb-1 text-base font-medium">Photo (optional)</p>
          {shownPhoto && (
            <img src={shownPhoto} alt="" className="mb-3 aspect-square w-40 rounded-xl border border-gray-200 object-cover" />
          )}
          {photo && (
            <p className="mb-2 text-sm text-gray-600">Ready: {Math.round(photo.prepared.main.size / 1024)} KB</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className={buttonClass("secondary", "cursor-pointer", "sm")}>
              {photoState === "working" ? "Preparing…" : shownPhoto ? "Change photo" : "Choose photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} className="sr-only" disabled={photoState === "working"} />
            </label>
            {shownPhoto && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setPhoto(null);
                  setDropPhoto(true);
                }}
              >
                Remove photo
              </Button>
            )}
          </div>
          <p className="mt-1 text-sm text-gray-600">JPG, PNG or WebP, up to 5 MB. We make it smaller before uploading.</p>
          {errors.photo && <p className="mt-1 text-sm font-medium text-red-700">{errors.photo}</p>}
        </div>

        <Button type="submit" disabled={busy || photoState === "working"}>
          {busy ? "Save ho raha hai…" : product ? "Save karo" : "Product jodo"}
        </Button>
      </form>
      {product && (
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="mt-8 min-h-12 w-full rounded-xl text-base font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          Delete product
        </button>
      )}
    </>
  );
}
