import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, buttonClass, Heading, Loading, Screen, TextField } from "../components/ui";
import { useAuth } from "../lib/auth";
import { authErrorMessage } from "../lib/errors";
import { supabase } from "../lib/supabase";
import { fieldErrors, newPasswordSchema, type FieldErrors } from "../lib/validation";

// The reset email links here. Supabase reads the link and logs the user in,
// then the user picks a new password. Opened any other way, it only explains.
export default function ResetPassword() {
  const { session, loading, recovery } = useAuth();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (loading) return <Loading />;

  if (done) {
    return (
      <Screen>
        <Heading title="Password changed" hint="Naya password set ho gaya." />
        <Link to="/dashboard" className={buttonClass()}>
          Go to dashboard
        </Link>
      </Screen>
    );
  }

  if (!session) {
    return (
      <Screen>
        <Heading title="Link expired" hint="Ye link ab kaam nahi karta. Naya link mangwao." />
        <p className="mb-8 text-lg">This password reset link is not valid any more. Please ask for a new one.</p>
        <Link to="/forgot-password" className={buttonClass()}>
          Send a new link
        </Link>
      </Screen>
    );
  }

  if (!recovery) {
    return (
      <Screen>
        <Heading title="Change your password" hint="Email wale link se hi naya password banta hai." />
        <p className="mb-8 text-lg">For your safety, a new password can be set only from the link in a password reset email.</p>
        <Link to="/forgot-password" className={buttonClass()}>
          Email me a reset link
        </Link>
      </Screen>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError("");
    const parsed = newPasswordSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    setBusy(false);
    if (error) return setFormError(authErrorMessage(error));
    setDone(true);
  }

  return (
    <Screen>
      <Heading title="Set a new password" hint="Naya password daalo." />
      {formError && <Alert tone="error">{formError}</Alert>}
      <form onSubmit={onSubmit} noValidate>
        <TextField
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password}
        />
        <TextField
          label="Confirm new password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          error={errors.confirm}
        />
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save password"}
        </Button>
      </form>
    </Screen>
  );
}
