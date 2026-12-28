import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { Alert, Button, Field, Input } from "../components/ui";
import { ApiError, errorMessage } from "../lib/api";
import { useLogin } from "../lib/auth";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/bots";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clientErrors: Record<string, string> = {};
    if (!email.trim()) clientErrors.email = "Email is required";
    if (!password) clientErrors.password = "Password is required";
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    try {
      await login.mutateAsync({ email, password });
      navigate(from, { replace: true });
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? error.fieldErrors() : {};
      setErrors(Object.keys(fieldErrors).length > 0 ? fieldErrors : { _form: errorMessage(error) });
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to manage your bots and documents.">
      <form onSubmit={submit} className="space-y-4" noValidate data-testid="login-form">
        {errors._form && <Alert testId="login-error">{errors._form}</Alert>}
        <Field id="login-email" label="Email" error={errors.email}>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            invalid={Boolean(errors.email)}
            data-testid="login-email-input"
          />
        </Field>
        <Field id="login-password" label="Password" error={errors.password}>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            invalid={Boolean(errors.password)}
            data-testid="login-password-input"
          />
        </Field>
        <Button type="submit" className="w-full" loading={login.isPending} data-testid="login-submit-button">
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        New to DocDesk?{" "}
        <Link to="/register" className="font-medium text-sky-700 hover:underline" data-testid="go-to-register-link">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
