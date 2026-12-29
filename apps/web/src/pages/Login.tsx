import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useCaptcha } from "../components/Turnstile";
import { Alert, Button, Heading, Screen, TextField } from "../components/ui";
import { useAuth } from "../lib/auth";
import { authErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { usePublicPage } from "../lib/usePageTitle";
import { fieldErrors, loginSchema, type FieldErrors } from "../lib/validation";

export default function Login() {
  usePublicPage("/login");
  const { session } = useAuth();
  const location = useLocation();
  const captcha = useCaptcha();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  // Logged in (also right after a successful login): go where the user was heading.
  if (session) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from?.startsWith("/") ? from : "/dashboard"} replace />;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = loginSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    if (captcha.blocker) return setFormError(captcha.blocker);

    setBusy(true);
    const check = await captcha.getToken();
    if (!check) return setBusy(false);
    const { error } = await supabase.auth.signInWithPassword({
      ...parsed.data,
      options: { captchaToken: check.token },
    });
    setBusy(false);
    if (error) {
      captcha.refresh();
      setFormError(authErrorMessage(error));
    }
  }

  return (
    <Screen>
      <Heading title="Login" hint="Apne account mein login karo." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" inputMode="email" autoComplete="email" error={errors.email} />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          error={errors.password}
        />
        {captcha.widget}
        <Button type="submit" disabled={busy}>
          {busy ? (captcha.checking ? "Security check ho raha hai…" : "Logging in…") : "Login"}
        </Button>
      </form>
      <div className="mt-6 space-y-4 text-center text-base">
        <Link to="/forgot-password" className="inline-block py-2 font-medium text-accent underline">
          Password bhool gaye?
        </Link>
        <p>
          Naye ho?{" "}
          <Link to="/signup" className="inline-block py-2 font-medium text-accent underline">
            Free account banao
          </Link>
        </p>
      </div>
    </Screen>
  );
}
