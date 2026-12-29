import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useCaptcha } from "../components/Turnstile";
import { Alert, Button, buttonClass, Heading, Screen, TextField } from "../components/ui";
import { useAuth } from "../lib/auth";
import { authErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { usePublicPage } from "../lib/usePageTitle";
import { fieldErrors, signupSchema, type FieldErrors } from "../lib/validation";

export default function Signup() {
  usePublicPage("/signup");
  const { session } = useAuth();
  const captcha = useCaptcha();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  // Logged in right away when email confirmation is off in Supabase.
  if (session) return <Navigate to="/dashboard" replace />;
  if (sentTo) return <CheckEmail email={sentTo} />;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = signupSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (captcha.blocker) return setFormError(captcha.blocker);

    setBusy(true);
    const check = await captcha.getToken();
    if (!check) return setBusy(false);
    const { data, error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        captchaToken: check.token,
        emailRedirectTo: `${window.location.origin}/dashboard`,
      },
    });
    setBusy(false);
    if (error) {
      captcha.refresh();
      return setFormError(authErrorMessage(error));
    }
    // No session means Supabase sent a confirmation email first.
    if (!data.session) setSentTo(parsed.data.email);
  }

  return (
    <Screen>
      <Heading title="Free account banao" hint="Apni dukaan ya service business ke liye free account banao." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" error={errors.email} />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="Kam se kam 8 akshar."
          error={errors.password}
        />
        <TextField
          label="Password dobara likho"
          name="confirm"
          type="password"
          autoComplete="new-password"
          error={errors.confirm}
        />
        {captcha.widget}
        <Button type="submit" disabled={busy}>
          {busy ? (captcha.checking ? "Security check ho raha hai…" : "Creating account…") : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-center text-base">
        Account pehle se hai?{" "}
        <Link to="/login" className="inline-block py-2 font-medium text-accent underline">
          Login
        </Link>
      </p>
    </Screen>
  );
}

function CheckEmail({ email }: { email: string }) {
  return (
    <Screen>
      <Heading title="Apna email dekho" hint="Email kholo aur link par tap karo." />
      <p className="mb-4 text-lg">
        Humne <strong className="break-all">{email}</strong> par link bheja hai. Use kholo, account chalu ho jayega.
      </p>
      <ul className="mb-8 list-disc space-y-2 pl-6 text-base text-gray-700">
        <li>Email nahi aaya? Spam folder dekho.</li>
        <li>Is email se pehle se account hai? Seedha login karo.</li>
      </ul>
      <Link to="/login" className={buttonClass("secondary")}>
        Login par jao
      </Link>
    </Screen>
  );
}
