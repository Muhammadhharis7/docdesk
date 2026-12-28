import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AuthLayout } from "../components/AuthLayout";
import { Alert, Button, Field, Input } from "../components/ui";
import { ApiError, errorMessage } from "../lib/api";
import { useRegister } from "../lib/auth";

export default function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const register = useRegister();
  const navigate = useNavigate();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clientErrors: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) clientErrors.email = "Enter a valid email address";
    if (password.length < 8) clientErrors.password = "Password must be at least 8 characters";
    if (confirm !== password) clientErrors.confirm = "Passwords don't match";
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    try {
      await register.mutateAsync({ email, password });
      toast.success("Account created");
      navigate("/bots", { replace: true });
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? error.fieldErrors() : {};
      if (error instanceof ApiError && error.code === "EMAIL_TAKEN") {
        setErrors({ email: error.message });
      } else {
        setErrors(Object.keys(fieldErrors).length > 0 ? fieldErrors : { _form: errorMessage(error) });
      }
    }
  }

  return (
    <AuthLayout title="Create your account" subtitle="Set up a support bot for your business in minutes.">
      <form onSubmit={submit} className="space-y-4" noValidate data-testid="register-form">
        {errors._form && <Alert testId="register-error">{errors._form}</Alert>}
        <Field id="register-email" label="Email" error={errors.email}>
          <Input
            id="register-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            invalid={Boolean(errors.email)}
            data-testid="register-email-input"
          />
        </Field>
        <Field id="register-password" label="Password" hint="At least 8 characters." error={errors.password}>
          <Input
            id="register-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            invalid={Boolean(errors.password)}
            data-testid="register-password-input"
          />
        </Field>
        <Field id="register-confirm" label="Confirm password" error={errors.confirm}>
          <Input
            id="register-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            invalid={Boolean(errors.confirm)}
            data-testid="register-confirm-input"
          />
        </Field>
        <Button type="submit" className="w-full" loading={register.isPending} data-testid="register-submit-button">
          Create account
        </Button>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-sky-700 hover:underline" data-testid="go-to-login-link">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
