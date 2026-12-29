import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PhotoField, type NewPhoto } from "../../components/PhotoField";
import { ShopAbout, ShopHeader, ShopProducts, type ShopPhotos } from "../../components/ShopPage";
import { useToast } from "../../components/Toast";
import { Alert, Button, buttonClass, Card, Heading, TextArea, TextField } from "../../components/ui";
import { hasShop, publicLink, updateBusiness, useCurrentBusiness, type Business } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { DAYS } from "../../lib/hours";
import { prepareCover, prepareLogo, type PreparedPhoto } from "../../lib/images";
import { SOCIAL, SOCIAL_KEYS } from "../../lib/links";
import { listProducts, photoUrl, removePhoto, uploadErrorMessage, uploadPhoto } from "../../lib/products";
import type { ShopBusiness, ShopProduct } from "../../lib/shop";
import { THEMES } from "../../lib/themes";
import { useLoad } from "../../lib/useLoad";
import { fieldErrors, shopProfileSchema, type FieldErrors } from "../../lib/validation";
import { BackToSettings } from "./Settings";

const CATEGORIES = ["Kirana", "Dairy", "Bakery", "Sweets", "Water supply", "Medical", "Fruits aur sabzi", "AC repair", "RO service", "Electrical", "Pest control"];

const PHOTOS = ["cover_path", "logo_path", "owner_photo_path"] as const;
type PhotoKey = (typeof PHOTOS)[number];
type PhotoState = Record<PhotoKey, NewPhoto | null | "remove">;
const NO_CHANGE: PhotoState = { cover_path: null, logo_path: null, owner_photo_path: null };

const startValues = (b: Business) => ({
  name: b.name,
  tagline: b.tagline ?? "",
  owner_name: b.owner_name ?? "",
  category: b.category ?? "",
  about: b.about ?? "",
  city: b.city ?? "",
  address: b.address ?? "",
  pincode: b.pincode ?? "",
  whatsapp_number: b.whatsapp_number ?? "",
  upi_id: b.upi_id ?? "",
  opens_at: b.opens_at?.slice(0, 5) ?? "",
  closes_at: b.closes_at?.slice(0, 5) ?? "",
  weekly_off: b.weekly_off === null ? "" : String(b.weekly_off),
  list_in_search: b.list_in_search,
  theme: b.theme,
  instagram_url: b.instagram_url ?? "",
  facebook_url: b.facebook_url ?? "",
  youtube_url: b.youtube_url ?? "",
  x_url: b.x_url ?? "",
  maps_url: b.maps_url ?? "",
  place: b.lat === null ? "" : `${b.lat}, ${b.lng}`,
});
type Values = ReturnType<typeof startValues>;

// The page as it would look with what is typed now. A field with a mistake in it (half a UPI ID,
// half a link) keeps its saved value until it is right.
export function previewBusiness(saved: Business, values: Values): ShopBusiness {
  const shape = shopProfileSchema.shape;
  const good: Record<string, unknown> = {};
  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    const parsed = shape[key].safeParse(values[key]);
    if (parsed.success) good[key] = parsed.data;
  }
  const { place, ...rest } = good as { place?: { lat: number; lng: number } | null };
  return {
    ...saved,
    opens_at: null,
    closes_at: null,
    online_payment: null,
    ...rest,
    ...(place !== undefined && { lat: place?.lat ?? null, lng: place?.lng ?? null }),
  };
}

// Dashboard > Settings > "Dukaan ka page sajao": everything on the shop's page, with a live preview.
export default function ShopProfile() {
  const { business, setBusiness } = useCurrentBusiness();
  const toast = useToast();
  const [values, setValues] = useState(() => startValues(business));
  const [photos, setPhotos] = useState<PhotoState>(NO_CHANGE);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const products = useLoad(`preview-products:${business.id}`, () => (hasShop(business.type) ? listProducts(business.id) : Promise.resolve([])));

  function update<K extends keyof Values>(field: K, value: Values[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
  }
  const field = (key: Exclude<keyof Values, "list_in_search" | "theme">) => ({
    value: values[key],
    onChange: (e: { target: { value: string } }) => update(key, e.target.value),
    error: errors[key],
  });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    const parsed = shopProfileSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setMessage("Kuch jaankari sahi nahi hai. Laal line wale box dekho.");
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setErrors({});
    setBusy(true);

    // New photos first, so the profile never points at a file that isn't there.
    const paths: Record<PhotoKey, string | null> = { cover_path: business.cover_path, logo_path: business.logo_path, owner_photo_path: business.owner_photo_path };
    const uploaded: string[] = [];
    for (const key of PHOTOS) {
      const photo = photos[key];
      if (photo === "remove") paths[key] = null;
      else if (photo) {
        const { path, error } = await uploadPhoto(business.id, photo.prepared);
        if (error || !path) {
          setBusy(false);
          uploaded.forEach((p) => void removePhoto(p));
          return setMessage(uploadErrorMessage(error));
        }
        uploaded.push(path);
        paths[key] = path;
      }
    }

    const { place, ...rest } = parsed.data;
    const { business: saved, error } = await updateBusiness(business.id, { ...rest, lat: place?.lat ?? null, lng: place?.lng ?? null, ...paths });
    setBusy(false);
    if (error || !saved) {
      uploaded.forEach((p) => void removePhoto(p));
      return setMessage(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    }
    for (const key of PHOTOS) if (business[key] !== saved[key]) void removePhoto(business[key]);
    setBusiness(saved);
    setValues(startValues(saved)); // links as they were cleaned
    setPhotos(NO_CHANGE);
    toast("Save ho gaya. Aapka page badal gaya.");
  }

  const shown = previewBusiness(business, values);
  const address = (key: PhotoKey, size: "full" | "thumb" = "thumb") => {
    const photo = photos[key];
    if (photo === "remove") return null;
    return photo ? photo.preview : business[key] && photoUrl(business[key], size);
  };
  const shownPhotos: ShopPhotos = { cover: address("cover_path", "full"), logo: address("logo_path"), owner: address("owner_photo_path") };
  const page = <Preview business={shown} photos={shownPhotos} products={products.data ?? []} />;

  const photoField = (key: PhotoKey, label: string, hint: string, prepare: (file: File) => Promise<PreparedPhoto>, shape: string) => (
    <PhotoField
      label={label}
      hint={hint}
      current={business[key] && photoUrl(business[key])}
      value={photos[key]}
      onChange={(value) => setPhotos((p) => ({ ...p, [key]: value }))}
      prepare={prepare}
      shape={shape}
    />
  );
  const selectClass = "min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-lg outline-none focus:border-accent focus:ring-4 focus:ring-accent/20";

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
      <div className="min-w-0">
        <BackToSettings />
        <Heading title="Dukaan ka page sajao" hint="Jo yahan badloge, preview mein turant dikhega. Pasand aaye to Save karo." />
        <form ref={form} onSubmit={onSubmit} noValidate>
          <Card title="Rang">
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Page ka rang">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={values.theme === t.id}
                  onClick={() => update("theme", t.id)}
                  className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border-2 text-xs font-medium min-[360px]:text-sm ${values.theme === t.id ? "border-gray-900" : "border-gray-200"}`}
                >
                  <span aria-hidden="true" className={`size-8 rounded-full ${t.dot}`} />
                  {t.label}
                </button>
              ))}
            </div>
          </Card>

          <Card title="Photo">
            {photoField("cover_path", "Dukaan ki badi photo (cover)", "Dukaan ke bahar ki ya saaman ki saaf photo. Link share karne par yahi photo dikhegi.", prepareCover, "aspect-[1200/630] w-full rounded-xl")}
            {photoField("logo_path", "Logo", "JPG, PNG ya WebP, 5 MB tak. Hum ise chhota karke rakhte hain.", prepareLogo, "size-28 rounded-full")}
            {photoField("owner_photo_path", "Owner ki photo (optional)", "Aapki photo se customer ko bharosa hota hai. Ye sabko dikhegi.", prepareLogo, "size-28 rounded-full")}
          </Card>

          <Card title="Dukaan ki jaankari">
            <TextField label="Dukaan ka naam" maxLength={100} {...field("name")} />
            <TextField label="Tagline (optional)" maxLength={80} placeholder="jaise: 30 saal se aapke saath" {...field("tagline")} />
            <TextField label="Owner ka naam (optional)" maxLength={60} placeholder="jaise: Ramesh Sharma" {...field("owner_name")} />
            <TextField label="Kya bechte ho / kya kaam hai" list="categories" placeholder="jaise Kirana" maxLength={60} {...field("category")} />
            <datalist id="categories">
              {CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <TextArea label="Dukaan ke baare mein (optional)" rows={3} maxLength={500} placeholder="Kab se hai, kya khaas hai, delivery kahan tak…" {...field("about")} />
            <TextField label="WhatsApp number" prefix="+91" type="tel" inputMode="tel" {...field("whatsapp_number")} />
            <TextField label="UPI ID" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="yourname@okhdfcbank" hint="Order ke baad customer isi par pay karega." {...field("upi_id")} />
          </Card>

          <Card title="Timing">
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Khulne ka time" type="time" {...field("opens_at")} />
              <TextField label="Band hone ka time" type="time" {...field("closes_at")} />
            </div>
            <label className="block">
              <span className="mb-1 block text-base font-medium">Chhutti ka din</span>
              <select value={values.weekly_off} onChange={(e) => update("weekly_off", e.target.value)} className={selectClass}>
                <option value="">Koi chhutti nahi</option>
                {DAYS.map((day, i) => (
                  <option key={day} value={i}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
          </Card>

          <Card title="Dukaan kahan hai">
            <TextArea label="Pata" hint="Ye sabko dikhega. Ghar ka pata nahi dikhana ho to sirf area likho." rows={2} maxLength={200} {...field("address")} />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Sheher" maxLength={100} {...field("city")} />
              <TextField label="PIN code" inputMode="numeric" maxLength={7} {...field("pincode")} />
            </div>
            <TextField label="Google Maps ka link (optional)" type="url" inputMode="url" placeholder="https://maps.app.goo.gl/…" hint="Google Maps mein apni dukaan kholo, Share dabao, link copy karke yahan daalo." {...field("maps_url")} />
            <TextField label="Map pin (optional)" placeholder="18.5074, 73.8077" hint="Google Maps mein dukaan ki jagah ko daba kar rakho: upar do number aayenge, wahi yahan daalo." {...field("place")} />
          </Card>

          <Card title="Social media (optional)">
            {SOCIAL_KEYS.map((key) => (
              <TextField key={key} label={SOCIAL[key].label} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={500} placeholder={SOCIAL[key].example} {...field(key)} />
            ))}
          </Card>

          <label className="mb-6 flex min-h-14 items-center gap-3 rounded-xl border border-gray-300 px-4 py-3">
            <input type="checkbox" checked={values.list_in_search} onChange={(e) => update("list_in_search", e.target.checked)} className="h-6 w-6 shrink-0 accent-accent" />
            <span>
              <span className="block text-lg font-semibold">Google par dikhao</span>
              <span className="block text-sm text-gray-600">Band karoge to page sirf aapke link se khulega, search mein nahi aayega.</span>
            </span>
          </label>

          {message && <Alert tone="error">{message}</Alert>}
          {/* Always in reach: above the phone's bottom menu. */}
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-[5] -mx-4 grid grid-cols-2 gap-2 border-t border-gray-200 bg-white p-3 md:bottom-0 lg:grid-cols-1">
            <Button variant="secondary" size="sm" className="lg:hidden" onClick={() => preview.current?.showModal()}>
              Preview dekho
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Save ho raha hai…" : "Save karo"}
            </Button>
          </div>
        </form>
        <p className="mt-4 text-base text-gray-700">
          Page ka link badalna ho to{" "}
          <Link to="/dashboard/settings" className="font-medium text-accent underline">
            Settings
          </Link>{" "}
          mein jao.
        </p>
        <a href={publicLink(business.slug)} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "mt-3")}>
          Asli page kholo
        </a>
      </div>

      <aside className="hidden lg:block" aria-label="Preview">
        <div className="sticky top-20">
          <p className="mb-2 text-base font-semibold text-gray-700">Preview: customer ko aisa dikhega</p>
          <div className="h-[calc(100dvh-9rem)] overflow-y-auto rounded-3xl border-4 border-gray-800 bg-white">{page}</div>
        </div>
      </aside>
      <dialog ref={preview} aria-label="Preview" className="m-0 h-dvh max-h-none w-full max-w-none bg-white p-0 text-gray-900">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 py-2">
          <p className="text-base font-semibold">Preview</p>
          <button type="button" onClick={() => preview.current?.close()} className="min-h-12 rounded-xl px-4 text-base font-semibold text-accent">
            Band karo
          </button>
        </div>
        {page}
      </dialog>
    </div>
  );
}

// The real parts of the shop's page. "inert": nothing in it can be tapped by accident.
function Preview({ business, photos, products }: { business: ShopBusiness; photos: ShopPhotos; products: ShopProduct[] }) {
  // Not the whole list: a small shop's phone should not draw 500 photos for a preview.
  const some = useMemo(() => products.filter((p) => (p as ShopProduct & { is_available?: boolean }).is_available !== false).slice(0, 6), [products]);
  return (
    <div data-theme={business.theme} inert className="pb-8">
      <ShopHeader business={business} photos={photos} />
      <div className="px-4 pt-5">
        {some.length > 0 && <ShopProducts products={some} cart={{}} onQty={() => {}} />}
        <ShopAbout business={business} />
      </div>
    </div>
  );
}
