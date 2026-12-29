import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { SiteFooter, SiteHeader } from "./Site";

// No Supabase imports in this file: the public pages use it and must stay small.

type Variant = "primary" | "secondary" | "danger";
type Size = "lg" | "md" | "sm";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-dark",
  secondary: "border border-gray-300 bg-white text-gray-900 hover:bg-gray-50",
  danger: "bg-red-700 text-white hover:bg-red-800",
};

// "sm" keeps the same tap height but fits three buttons side by side on a small phone.
// "lg" is for the one main action a technician taps, like "Job done".
const SIZES: Record<Size, string> = {
  lg: "min-h-14 px-5 text-xl",
  md: "min-h-12 px-5 text-lg",
  sm: "min-h-12 px-2 text-base",
};

export function buttonClass(variant: Variant = "primary", extra = "", size: Size = "md") {
  return `flex w-full items-center justify-center rounded-xl text-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 ${SIZES[size]} ${VARIANTS[variant]} ${extra}`;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size };

export function Button({ variant = "primary", size = "md", className = "", type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, className, size)} {...props} />;
}

// Page frame for screens outside the dashboard (login, signup, onboarding): the site's header
// and footer. `action` sits on the right of the header, e.g. <LogoutButton /> from Session.tsx.
export function Screen({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader action={action} />
      <main className="mx-auto w-full max-w-md flex-1 px-4 pt-6 pb-12">{children}</main>
      <SiteFooter />
    </div>
  );
}

// Page title with an optional Hinglish helper line under it.
export function Heading({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      {hint && <p className="mt-1 text-base text-gray-600">{hint}</p>}
    </div>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  prefix?: string;
};

export function TextField({ label, hint, error, prefix, ...input }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  const border = error
    ? "border-red-600 focus-within:ring-red-200"
    : "border-gray-300 focus-within:border-accent focus-within:ring-accent/20";
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1 block text-base font-medium">
        {label}
      </label>
      <div className={`flex h-12 overflow-hidden rounded-xl border bg-white focus-within:ring-4 ${border}`}>
        {prefix && (
          <span className="flex items-center border-r border-gray-300 bg-gray-50 px-3 text-lg text-gray-600">
            {prefix}
          </span>
        )}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className="w-full min-w-0 bg-transparent px-4 text-lg outline-none"
          {...input}
        />
      </div>
      {hint && (
        <div id={`${id}-hint`} className="mt-1 text-sm text-gray-600">
          {hint}
        </div>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string };

export function TextArea({ label, hint, error, ...area }: AreaProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="mb-5">
      <label htmlFor={id} className="mb-1 block text-base font-medium">
        {label}
      </label>
      <textarea
        id={id}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`block w-full rounded-xl border bg-white px-4 py-3 text-lg outline-none focus:ring-4 ${
          error ? "border-red-600 focus:ring-red-200" : "border-gray-300 focus:border-accent focus:ring-accent/20"
        }`}
        {...area}
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-gray-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

const BADGES = {
  gray: "bg-gray-100 text-gray-800",
  green: "bg-accent-soft text-accent-dark",
  red: "bg-red-50 text-red-800",
  amber: "bg-amber-50 text-amber-900",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof BADGES; children: ReactNode }) {
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${BADGES[tone]}`}>{children}</span>;
}

const TONES = {
  error: "border-red-200 bg-red-50 text-red-800",
  warning: "border-amber-300 bg-amber-50 text-amber-900",
  info: "border-gray-200 bg-gray-50 text-gray-800",
  success: "border-accent/30 bg-accent-soft text-accent-dark",
};

export function Alert({ tone = "info", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`mb-5 rounded-xl border p-4 text-base break-words ${TONES[tone]}`}>
      {children}
    </div>
  );
}

// What a list shows when it has nothing in it: what's missing, and what to do next.
export function EmptyState({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div role="status" className="mb-5 rounded-2xl border-2 border-dashed border-gray-200 px-4 py-6 text-center">
      <p className="text-lg font-semibold text-gray-800">{title}</p>
      {hint && <p className="mt-1 text-base text-gray-600">{hint}</p>}
      {children && <div className="mt-4 text-left">{children}</div>}
    </div>
  );
}

// A titled block on a settings-style page.
export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl border border-gray-200 p-4">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function Loading() {
  // Requests are tried again for some seconds, so say at once why nothing opens.
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  return (
    <div role="status" className="flex flex-col items-center gap-3 p-10 text-lg text-gray-600">
      <span aria-hidden="true" className="size-8 animate-spin rounded-full border-4 border-accent/20 border-t-accent motion-reduce:animate-none" />
      <span className="text-center">{offline ? "Internet nahi chal raha. Internet chalu karo, phir page dobara kholo." : "Khul raha hai…"}</span>
    </div>
  );
}

// For a part of a page that failed to load.
export function PageError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <>
      <Alert tone="error">{message}</Alert>
      <Button variant="secondary" onClick={onRetry}>
        Phir try karo
      </Button>
    </>
  );
}
