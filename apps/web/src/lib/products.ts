import type { PreparedPhoto } from "./images";
import { supabase } from "./supabase";
import { must } from "./useLoad";
import { uuid } from "./uuid";

export type Product = {
  id: string;
  name: string;
  price_paise: number;
  mrp_paise: number | null; // the crossed-out price
  category: string | null;
  food_type: "veg" | "nonveg" | null;
  few_left: boolean;
  unit: string | null;
  image_path: string | null;
  reorder_days: number | null;
  is_available: boolean;
  sort_order: number;
};

// "*" and not a list: the first four of these only exist after 0011, and one unknown column fails
// the whole request.
export const PRODUCT_COLUMNS = "*";
const NEW_FIELDS = { mrp_paise: null, category: null, food_type: null, few_left: false };
const toProduct = (row: object) => ({ ...NEW_FIELDS, ...row }) as Product;

// Saves a product. Before 0011 the new fields can't be saved: without a value they are left out.
export async function saveProduct(businessId: string, id: string | null, row: Omit<Partial<Product>, "sort_order"> & { sort_order?: number | null }) {
  const save = (values: object) =>
    (id
      ? supabase.from("products").update(values).eq("business_id", businessId).eq("id", id)
      : supabase.from("products").insert({ business_id: businessId, ...values })
    ).select(PRODUCT_COLUMNS).single();
  const { error } = await save(row);
  const fields = Object.keys(NEW_FIELDS) as (keyof typeof NEW_FIELDS)[];
  if (error?.code !== "PGRST204" || fields.some((f) => row[f])) return error;
  return (await save(Object.fromEntries(Object.entries(row).filter(([f]) => !(f in NEW_FIELDS))))).error;
}

// Same numbers as enforce_plan_limit() in 0001_init.sql. Change both together.
export { PRODUCT_LIMITS } from "./limits";

const BUCKET = "product-images";

export async function listProducts(businessId: string) {
  const result = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("business_id", businessId)
    .order("sort_order")
    .order("name")
    .limit(1000);
  return (must(result) as object[]).map(toProduct);
}

export async function getProduct(businessId: string, id: string) {
  const result = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .eq("business_id", businessId)
    .eq("id", id)
    .maybeSingle();
  const row = must(result) as object | null;
  return row && toProduct(row);
}

// The small copy sits next to the photo: <business>/<id>.webp and <business>/<id>-thumb.webp
export function thumbPath(path: string) {
  return path.replace(/\.(webp|jpg)$/, "-thumb.$1");
}

export function photoUrl(path: string, size: "thumb" | "full" = "thumb") {
  return supabase.storage.from(BUCKET).getPublicUrl(size === "thumb" ? thumbPath(path) : path).data.publicUrl;
}

// Uploads both copies into the business's own folder (Storage rules allow only that).
// Returns the path to save on the product.
export async function uploadPhoto(businessId: string, photo: PreparedPhoto) {
  const path = `${businessId}/${uuid()}.${photo.ext}`;
  const options = { contentType: photo.main.type, cacheControl: "31536000", upsert: false };
  const main = await supabase.storage.from(BUCKET).upload(path, await photo.main.arrayBuffer(), options);
  if (main.error) return { path: null, error: main.error };
  const thumb = await supabase.storage.from(BUCKET).upload(thumbPath(path), await photo.thumb.arrayBuffer(), options);
  if (thumb.error) {
    await removePhoto(path);
    return { path: null, error: thumb.error };
  }
  return { path, error: null };
}

// Storage refuses a photo the rules don't allow. From the app that means the plan's
// photo space is full (0007_security_fixes.sql); anything else is the connection.
export function uploadErrorMessage(error: { message?: string } | null) {
  return error?.message?.includes("row-level security")
    ? "Aapke plan ki photo jagah bhar gayi hai. Purani photo hatao ya plan upgrade karo."
    : "Photo upload nahi hui. Internet check karo aur phir try karo.";
}

// Best effort: a leftover file only costs a little storage.
export async function removePhoto(path: string | null) {
  if (path) await supabase.storage.from(BUCKET).remove([path, thumbPath(path)]);
}
