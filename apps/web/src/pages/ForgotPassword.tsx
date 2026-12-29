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
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
      captchaToken: captcha.token,
    });
    setBusy(false);
    captcha.reset();
    if (error) return setFormError(authErrorMessage(error));
    setSentTo(parsed.data.email);
  }

  if (sentTo) {
    return (
      <Screen>
        <Heading title="Check your email" hint="Email mein password reset ka link bheja hai." />
        <p className="mb-8 text-lg">
          If <strong className="break-all">{sentTo}</strong> has an account, we have sent a link to set a new password.
          Check your Spam folder too.
        </p>
        <Link to="/login" className={buttonClass("secondary")}>
          Back to login
        </Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading title="Forgot password?" hint="Email daalo, hum naya password set karne ka link bhejenge." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" error={errors.email} />
        {captcha.widget}
        <Button type="submit" disabled={busy || captcha.waitText !== null}>
          {busy ? "Sending…" : (captcha.waitText ?? "Send reset link")}
        </Button>
      </form>
      <p className="mt-6 text-center text-base">
        <Link to="/login" className="inline-block py-2 font-medium text-accent underline">
          Back to login
        </Link>
      </p>
    </Screen>
  );
}
