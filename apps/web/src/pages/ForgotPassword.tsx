import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useCaptcha } from "../components/Turnstile";
import { Alert, Button, buttonClass, Heading, Screen, TextField } from "../components/ui";
import { authErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { fieldErrors, forgotPasswordSchema, type FieldErrors } from "../lib/validation";

export default function ForgotPassword() {
  const captcha = useCaptcha();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = forgotPasswordSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (captcha.blocker) return setFormError(captcha.blocker);

    setBusy(true);
    const check = await captcha.getToken();
    if (!check) return setBusy(false);
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken: check.token,
    });
    setBusy(false);
    if (error) {
      captcha.refresh();
      return setFormError(authErrorMessage(error));
    }
    setSentTo(parsed.data.email);
  }

  if (sentTo) {
    return (
      <Screen>
        <Heading title="Apna email dekho" hint="Email mein password reset ka link bheja hai." />
        <p className="mb-8 text-lg">
          Agar <strong className="break-all">{sentTo}</strong> ka account hai, to humne naya password set karne ka link bhej diya hai. Spam folder bhi dekho.
        </p>
        <Link to="/login" className={buttonClass("secondary")}>
          Login par jao
        </Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading title="Password bhool gaye?" hint="Email daalo, hum naya password set karne ka link bhejenge." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" error={errors.email} />
        {captcha.widget}
        <Button type="submit" disabled={busy}>
          {busy ? (captcha.checking ? "Security check ho raha hai…" : "Bhej rahe hain…") : "Link bhejo"}
        </Button>
      </form>
      <p className="mt-6 text-center text-base">
        <Link to="/login" className="inline-block py-2 font-medium text-accent underline">
          Login par jao
        </Link>
      </p>
    </Screen>
  );
}
