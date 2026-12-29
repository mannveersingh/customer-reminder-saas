import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { PhotoField, type NewPhoto } from "../../components/PhotoField";
import { useToast } from "../../components/Toast";
import { Alert, Button, buttonClass, Card, Heading, TextArea, TextField } from "../../components/ui";
import { publicLink, updateBusiness, useCurrentBusiness } from "../../lib/business";
import { dbErrorMessage } from "../../lib/errors";
import { DAYS } from "../../lib/hours";
import { prepareCover, prepareLogo } from "../../lib/images";
import { photoUrl, removePhoto, uploadErrorMessage, uploadPhoto } from "../../lib/products";
import { fieldErrors, shopProfileSchema, type FieldErrors } from "../../lib/validation";
import { BackToSettings } from "./Settings";

const CATEGORIES = ["Kirana", "Dairy", "Bakery", "Sweets", "Water supply", "Medical", "Fruits aur sabzi", "AC repair", "RO service", "Electrical", "Pest control"];

// What customers see at the top of the shop page and in link previews.
export default function ShopProfile() {
  const { business, setBusiness } = useCurrentBusiness();
  const toast = useToast();
  const [values, setValues] = useState({
    category: business.category ?? "",
    address: business.address ?? "",
    opens_at: business.opens_at?.slice(0, 5) ?? "",
    closes_at: business.closes_at?.slice(0, 5) ?? "",
    weekly_off: business.weekly_off === null ? "" : String(business.weekly_off),
    list_in_search: business.list_in_search,
  });
  const [cover, setCover] = useState<NewPhoto | null | "remove">(null);
  const [logo, setLogo] = useState<NewPhoto | null | "remove">(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function update<K extends keyof typeof values>(field: K, value: (typeof values)[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: "" }));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    const parsed = shopProfileSchema.safeParse(values);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);

    // New photos first, so the profile never points at a file that isn't there.
    const paths = { cover_path: business.cover_path, logo_path: business.logo_path };
    const uploaded: string[] = [];
    for (const [field, photo] of [["cover_path", cover], ["logo_path", logo]] as const) {
      if (photo === "remove") paths[field] = null;
      else if (photo) {
        const { path, error } = await uploadPhoto(business.id, photo.prepared);
        if (error || !path) {
          setBusy(false);
          uploaded.forEach((p) => void removePhoto(p));
          return setMessage(uploadErrorMessage(error));
        }
        uploaded.push(path);
        paths[field] = path;
      }
    }

    const { business: saved, error } = await updateBusiness(business.id, { ...parsed.data, ...paths });
    setBusy(false);
    if (error || !saved) {
      uploaded.forEach((p) => void removePhoto(p));
      return setMessage(error ? dbErrorMessage(error) : "Save nahi hua. Phir try karo.");
    }
    if (business.cover_path !== saved.cover_path) void removePhoto(business.cover_path);
    if (business.logo_path !== saved.logo_path) void removePhoto(business.logo_path);
    setBusiness(saved);
    setCover(null);
    setLogo(null);
    toast("Profile save ho gayi.");
  }

  const selectClass = "min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-lg outline-none focus:border-accent focus:ring-4 focus:ring-accent/20";

  return (
    <>
      <BackToSettings />
      <Heading title="Dukaan ki profile" hint="Ye sab aapke dukaan ke page par customer ko dikhega." />
      <form onSubmit={onSubmit} noValidate>
        <Card title="Photo">
          <PhotoField
            label="Dukaan ki badi photo (cover)"
            hint="Dukaan ke bahar ki ya saaman ki saaf photo. Link share karne par yahi photo dikhegi."
            current={business.cover_path && photoUrl(business.cover_path)}
            value={cover}
            onChange={setCover}
            prepare={prepareCover}
            shape="aspect-[1200/630] w-full rounded-xl"
          />
          <PhotoField
            label="Logo ya chhoti photo"
            hint="JPG, PNG ya WebP, 5 MB tak. Hum ise chhota karke rakhte hain."
            current={business.logo_path && photoUrl(business.logo_path)}
            value={logo}
            onChange={setLogo}
            prepare={prepareLogo}
            shape="size-28 rounded-full"
          />
        </Card>
        <Card title="Jaankari">
          <TextField
            label="Kya bechte ho / kya kaam hai"
            value={values.category}
            onChange={(e) => update("category", e.target.value)}
            list="categories"
            placeholder="jaise Kirana"
            maxLength={60}
            error={errors.category}
          />
          <datalist id="categories">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <TextArea
            label="Dukaan ka pata"
            hint="Ye sabko dikhega. Ghar ka pata nahi dikhana ho to sirf area likho."
            value={values.address}
            onChange={(e) => update("address", e.target.value)}
            rows={2}
            maxLength={200}
            error={errors.address}
          />
          <p className="mb-4 text-base text-gray-700">
            Sheher aur WhatsApp number{" "}
            <Link to="/dashboard/settings" className="font-medium text-accent underline">
              Settings
            </Link>{" "}
            mein hain{business.city ? `: ${business.city}` : ""}.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Khulne ka time" type="time" value={values.opens_at} onChange={(e) => update("opens_at", e.target.value)} error={errors.opens_at} />
            <TextField label="Band hone ka time" type="time" value={values.closes_at} onChange={(e) => update("closes_at", e.target.value)} error={errors.closes_at} />
          </div>
          <label className="mb-5 block">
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
          <label className="flex min-h-14 items-center gap-3 rounded-xl border border-gray-300 px-4 py-3">
            <input
              type="checkbox"
              checked={values.list_in_search}
              onChange={(e) => update("list_in_search", e.target.checked)}
              className="h-6 w-6 shrink-0 accent-accent"
            />
            <span>
              <span className="block text-lg font-semibold">Google par dikhao</span>
              <span className="block text-sm text-gray-600">Band karoge to page sirf aapke link se khulega, search mein nahi aayega.</span>
            </span>
          </label>
        </Card>
        {message && <Alert tone="error">{message}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? "Save ho raha hai…" : "Profile save karo"}
        </Button>
      </form>
      <a href={publicLink(business.slug)} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "mt-3")}>
        Apna page dekho
      </a>
    </>
  );
}
