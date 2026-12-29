import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hoursText, inHours } from "../lib/hours";
import { directionsUrl, SOCIAL, SOCIAL_KEYS, type SocialKey } from "../lib/links";
import { formatPaise } from "../lib/money";
import { photoUrl } from "../lib/products";
import type { Cart, ShopBusiness, ShopProduct } from "../lib/shop";
import { formatPhone } from "../lib/validation";
import { Badge, Button, buttonClass, EmptyState } from "./ui";

// The parts of a shop's page. pages/PublicShop.tsx shows them to customers, and the dashboard
// shows the same parts as the live preview, so the preview can't differ from the real page.

export const MAX_QTY = 99;

// Addresses of the three photos. The preview passes its own, for photos not uploaded yet.
export type ShopPhotos = { cover: string | null; logo: string | null; owner: string | null };
export const savedPhotos = (b: Pick<ShopBusiness, "cover_path" | "logo_path" | "owner_photo_path">): ShopPhotos => ({
  cover: b.cover_path && photoUrl(b.cover_path, "full"),
  logo: b.logo_path && photoUrl(b.logo_path),
  owner: b.owner_photo_path && photoUrl(b.owner_photo_path),
});

export function ShopLogo({ name, photo, className }: { name: string; photo: string | null; className: string }) {
  const box = `shrink-0 rounded-full border-2 border-white shadow-sm ${className}`;
  return photo ? (
    <img src={photo} alt={`${name} ka logo`} width={160} height={160} className={`${box} bg-white object-cover`} />
  ) : (
    <span aria-hidden="true" className={`${box} flex items-center justify-center bg-accent font-bold text-white`}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

const whatsappHello = (b: ShopBusiness) =>
  `https://wa.me/91${b.whatsapp_number}?text=${encodeURIComponent(`Namaste ${b.name}, maine aapka page dekha. Mujhe jaankari chahiye.`)}`;

// "Ramesh" -> "Ramesh ji", but "Ramesh ji" stays.
export const ownerLine = (name: string) => `Owner: ${name}${/\bji$/i.test(name.trim()) ? "" : " ji"}`;

type PartProps = { business: ShopBusiness; photos?: ShopPhotos };

// The top of the page: photo, name, whose shop it is, open or closed, and how to reach it.
export function ShopHeader({ business, photos = savedPhotos(business) }: PartProps) {
  const place = [business.category, business.city].filter(Boolean).join(" · ");
  const hours = hoursText(business);
  const way = directionsUrl(business);
  return (
    <header className="mx-auto w-full max-w-2xl">
      {photos.cover ? (
        <img src={photos.cover} alt={`${business.name} ki photo`} width={1200} height={630} fetchPriority="high" className="aspect-[1200/630] max-h-72 w-full bg-gray-100 object-cover sm:rounded-b-2xl" />
      ) : (
        <div aria-hidden="true" className="h-24 bg-gradient-to-br from-accent to-accent-dark sm:rounded-b-2xl" />
      )}
      <div className="px-4">
        <div className="-mt-10 flex items-end justify-between gap-3">
          <ShopLogo name={business.name} photo={photos.logo} className="size-24 text-5xl" />
          {!business.is_open ? <Badge tone="red">Band hai</Badge> : inHours(business) ? <Badge tone="green">Khula hai</Badge> : <Badge tone="amber">Abhi band ka time hai</Badge>}
        </div>
        <div className="rise">
          <h1 className="mt-3 text-3xl leading-tight font-extrabold break-words">{business.name}</h1>
          {business.tagline && <p className="mt-1 text-lg break-words text-accent-dark">{business.tagline}</p>}
          {place && <p className="mt-1 text-base text-gray-700">{place}</p>}
          {hours && <p className="text-base text-gray-700">Time: {hours}</p>}
          {business.owner_name && (
            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-accent-soft p-3">
              <ShopLogo name={business.owner_name} photo={photos.owner} className="size-14 text-2xl" />
              <p className="min-w-0 text-lg font-bold break-words">{ownerLine(business.owner_name)}</p>
            </div>
          )}
          {(business.whatsapp_number || way) && (
            <div className={`mt-3 grid gap-2 ${business.whatsapp_number && way ? "grid-cols-2" : ""}`}>
              {business.whatsapp_number && (
                <a href={whatsappHello(business)} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "press leading-tight", "sm")}>
                  WhatsApp karo
                </a>
              )}
              {way && (
                <a href={way} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "press leading-tight", "sm")}>
                  Dukaan tak ka rasta
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

const ICONS: Record<SocialKey, ReactNode> = {
  instagram_url: (
    <g fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r=".6" fill="currentColor" />
    </g>
  ),
  facebook_url: <path fill="currentColor" d="M14 22v-8h2.8l.5-3.4H14V8.5c0-1 .4-1.7 1.8-1.7h1.7V3.7C17 3.6 16.1 3.5 15.2 3.5c-2.7 0-4.5 1.6-4.5 4.6v2.5H7.8V14h2.9v8z" />,
  youtube_url: <path fill="currentColor" fillRule="evenodd" d="M5 5h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zm5 3.8v6.4l5.5-3.2z" />,
  x_url: <path fill="none" stroke="currentColor" strokeWidth="2.4" d="M4 4l16 16M20 4L4 20" />,
};

// The end of the page: about the shop, where it is, and its other pages.
export function ShopAbout({ business }: { business: ShopBusiness }) {
  const links = SOCIAL_KEYS.filter((k) => business[k] && SOCIAL[k].pattern.test(business[k]));
  const way = directionsUrl(business);
  const address = [business.address, [business.city, business.pincode].filter(Boolean).join(" - ")].filter(Boolean).join(", ");
  if (!business.about && !business.address && !way && links.length === 0) return null;
  return (
    <section className="mt-8 rounded-2xl border border-gray-200 p-4">
      <h2 className="text-xl font-bold">Dukaan ke baare mein</h2>
      {business.about && <p className="mt-2 text-base break-words whitespace-pre-line text-gray-800">{business.about}</p>}
      {(business.address || way) && address && <p className="mt-3 text-base break-words text-gray-800">{address}</p>}
      {business.whatsapp_number && (
        <a href={`tel:+91${business.whatsapp_number}`} className="mt-1 inline-block py-2 text-base font-medium text-accent underline">
          Call karo: {formatPhone(business.whatsapp_number)}
        </a>
      )}
      {way && (
        <a href={way} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "press mt-2")}>
          Directions (rasta dekho)
        </a>
      )}
      {links.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-3">
          {links.map((k) => (
            <li key={k}>
              <a
                href={business[k]!}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${business.name} ka ${SOCIAL[k].label}`}
                className="press flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent-dark"
              >
                <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
                  {ICONS[k]}
                </svg>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The square mark that food packets in India carry.
function FoodMark({ type }: { type: "veg" | "nonveg" }) {
  const color = type === "veg" ? "border-green-700" : "border-red-800";
  return (
    <span role="img" aria-label={type === "veg" ? "Veg" : "Non-veg"} className={`mr-1.5 inline-flex size-4 items-center justify-center border-2 align-[-2px] ${color}`}>
      <span className={`size-1.5 rounded-full ${type === "veg" ? "bg-green-700" : "bg-red-800"}`} />
    </span>
  );
}

export const percentOff = (p: Pick<ShopProduct, "price_paise" | "mrp_paise">) =>
  p.mrp_paise && p.mrp_paise > p.price_paise ? Math.floor(((p.mrp_paise - p.price_paise) / p.mrp_paise) * 100) : 0;

function Price({ product: p }: { product: ShopProduct }) {
  return (
    <p className="mt-1 text-lg font-bold">
      {formatPaise(p.price_paise)}
      {p.mrp_paise && p.mrp_paise > p.price_paise && (
        <s className="ml-2 text-base font-normal text-gray-600">
          <span className="sr-only">Pehle </span>
          {formatPaise(p.mrp_paise)}
        </s>
      )}
    </p>
  );
}

function ProductPhoto({ product: p, size }: { product: ShopProduct; size: "thumb" | "full" }) {
  return p.image_path ? (
    <img src={photoUrl(p.image_path, size)} alt={p.name} width={480} height={480} loading="lazy" decoding="async" className="aspect-square w-full bg-gray-100 object-cover" />
  ) : (
    <span aria-hidden="true" className="flex aspect-square w-full items-center justify-center bg-accent-soft text-5xl font-bold text-accent">
      {p.name.charAt(0).toUpperCase()}
    </span>
  );
}

export function categoriesOf(products: ShopProduct[]): string[] {
  return [...new Set(products.map((p) => p.category).filter((c): c is string => Boolean(c)))];
}

export function findProducts(products: ShopProduct[], search: string, category: string | null) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return products.filter((p) => {
    if (category && p.category !== category) return false;
    const text = `${p.name} ${p.category ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

type ProductsProps = {
  products: ShopProduct[];
  cart: Cart;
  onQty: (id: string, qty: number) => void;
  onOpen?: (id: string) => void; // someone looks at one product
};

const SEARCH_FROM = 9; // below this, everything is on two screens anyway

export function ShopProducts({ products, cart, onQty, onOpen }: ProductsProps) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const categories = useMemo(() => categoriesOf(products), [products]);
  const category = picked && categories.includes(picked) ? picked : null;
  const shown = useMemo(() => findProducts(products, search, category), [products, search, category]);
  const detail = products.find((p) => p.id === open);

  if (products.length === 0) return <EmptyState title="Abhi yahan kuch nahi hai." hint="Dukaan jald saaman jodegi. Thodi der baad dekho." />;
  return (
    <section aria-label="Saaman" className="@container">
      {products.length >= SEARCH_FROM && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Saaman dhundho"
          placeholder="Saaman dhundho"
          maxLength={60}
          className="mb-3 h-12 w-full rounded-xl border border-gray-300 bg-white px-4 text-lg outline-none focus:border-accent focus:ring-4 focus:ring-accent/20"
        />
      )}
      {categories.length > 1 && (
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Category">
          {[null, ...categories].map((c) => (
            <button
              key={c ?? ""}
              type="button"
              aria-pressed={category === c}
              onClick={() => setPicked(c)}
              className={`min-h-12 shrink-0 rounded-full border-2 px-4 text-base font-semibold ${category === c ? "border-accent bg-accent text-white" : "border-gray-200 bg-white"}`}
            >
              {c ?? "Sab"}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <EmptyState title="Ye saaman nahi mila." hint="Naam ka thoda hissa likh ke dekho." />}
      <ul className="rise grid grid-cols-2 gap-3 @md:grid-cols-3">
        {shown.map((p) => (
          <li key={p.id} className="press relative flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            <button
              type="button"
              onClick={() => {
                setOpen(p.id);
                onOpen?.(p.id);
              }}
              className="block text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              <ProductPhoto product={p} size="thumb" />
              {percentOff(p) > 0 && <span className="absolute top-2 left-2 rounded-full bg-accent px-2 py-0.5 text-sm font-bold text-white">{percentOff(p)}% kam</span>}
              <span className="block px-3 pt-3 text-base leading-snug font-semibold break-words">
                {p.food_type && <FoodMark type={p.food_type} />}
                {p.name}
              </span>
            </button>
            <div className="flex flex-1 flex-col px-3 pb-3">
              {p.unit && <p className="text-sm text-gray-600">{p.unit}</p>}
              <Price product={p} />
              {p.few_left && <p className="text-sm font-semibold text-amber-800">Thoda hi bacha hai</p>}
              <div className="mt-auto pt-2">
                <Stepper name={p.name} qty={cart[p.id] ?? 0} onChange={(q) => onQty(p.id, q)} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {detail && <ProductDialog product={detail} qty={cart[detail.id] ?? 0} onQty={(q) => onQty(detail.id, q)} onClose={() => setOpen(null)} />}
    </section>
  );
}

function ProductDialog({ product: p, qty, onQty, onClose }: { product: ShopProduct; qty: number; onQty: (qty: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog
      ref={box}
      aria-label={p.name}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) box.current?.close(); // the dark area around the box
      }}
      className="rise m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50"
    >
      <ProductPhoto product={p} size="full" />
      <div className="p-4">
        <h2 className="text-xl font-bold break-words">
          {p.food_type && <FoodMark type={p.food_type} />}
          {p.name}
        </h2>
        <p className="text-base text-gray-600">{[p.unit, p.category].filter(Boolean).join(" · ")}</p>
        <Price product={p} />
        {p.few_left && <p className="text-base font-semibold text-amber-800">Thoda hi bacha hai</p>}
        <div className="mt-4 space-y-2">
          <Stepper name={p.name} qty={qty} onChange={onQty} />
          <Button variant="secondary" onClick={() => box.current?.close()}>
            Band karo
          </Button>
        </div>
      </div>
    </dialog>
  );
}

export function Stepper({ name, qty, onChange }: { name: string; qty: number; onChange: (qty: number) => void }) {
  if (qty === 0) {
    return (
      <Button size="sm" onClick={() => onChange(1)} aria-label={`${name} cart mein jodo`}>
        Jodo
      </Button>
    );
  }
  const step = "h-12 w-12 shrink-0 rounded-xl border border-gray-300 text-2xl font-bold disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-1">
      <button type="button" className={step} onClick={() => onChange(qty - 1)} aria-label={`${name}: ek kam karo`}>
        −
      </button>
      {/* A new key for every number: the little jump plays again. */}
      <span key={qty} className="bump text-lg font-bold" aria-live="polite">
        {qty}
      </span>
      <button type="button" className={step} onClick={() => onChange(qty + 1)} disabled={qty >= MAX_QTY} aria-label={`${name}: ek aur jodo`}>
        +
      </button>
    </div>
  );
}
