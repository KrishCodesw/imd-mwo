"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RosterApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/provider";
import { validateLogin, type LoginFieldErrors } from "@/lib/auth/validation";

const MAX_PASSWORD_LENGTH = 256;

function describeError(err: unknown): string {
  if (err instanceof RosterApiError) {
    switch (err.code) {
      case "INVALID_CREDENTIALS":
        return "Email or password is incorrect.";
      case "RATE_LIMITED":
        return "Too many sign-in attempts. Please wait and try again.";
      case "CSRF_ORIGIN_REJECTED":
        return "This site is not allowed to sign in. Contact an administrator.";
      case "NETWORK_ERROR":
        return "Cannot reach the API. Check your connection and try again.";
      case "NOT_CONFIGURED":
        return "The API address is not configured.";
      default:
        return err.message;
    }
  }
  return "Sign-in failed. Please try again.";
}

export function LoginForm() {
  const { status, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginFieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const busy = submitting || status === "loading";

  // A returning browser may already have a valid refresh cookie.
  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/roster");
    }
  }, [status, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== "anonymous") return;

    const nextErrors = validateLogin(email, password);
    setErrors(nextErrors);
    setMessage(null);

    if (Object.keys(nextErrors).length > 0) return;
    if (password.length > MAX_PASSWORD_LENGTH) {
      setErrors({ password: "Password is too long." });
      return;
    }

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/roster");
      router.refresh();
    } catch (err) {
      setMessage(describeError(err));
      setSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <div className="form-field">
        <label htmlFor="admin-email">Email</label>
        <input
          id="admin-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (errors.email) {
              setErrors((current) => ({ ...current, email: undefined }));
            }
          }}
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "admin-email-error" : undefined}
          placeholder="name@mwo.local"
          disabled={busy}
        />
        {errors.email ? (
          <p className="field-error" id="admin-email-error">
            {errors.email}
          </p>
        ) : null}
      </div>

      <div className="form-field">
        <label htmlFor="admin-password">Password</label>
        <div className="password-field">
          <input
            id="admin-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            maxLength={MAX_PASSWORD_LENGTH}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (errors.password) {
                setErrors((current) => ({ ...current, password: undefined }));
              }
            }}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? "admin-password-error" : undefined
            }
            placeholder="Enter password"
            disabled={busy}
          />
          <button
            className="password-toggle"
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            disabled={busy}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {errors.password ? (
          <p className="field-error" id="admin-password-error">
            {errors.password}
          </p>
        ) : null}
      </div>

      <button
        className="primary-button login-submit"
        type="submit"
        disabled={busy}
      >
        {status === "loading"
          ? "Checking session…"
          : submitting
            ? "Signing in…"
            : "Sign in"}
      </button>

      {message ? (
        <p className="form-notice" role="alert">
          {message}
        </p>
      ) : null}
    </form>
  );
}
