"use client";

import type { FormEvent } from "react";
import { useState } from "react";

type FieldErrors = {
  identifier?: string;
  password?: string;
};

function validate(identifier: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedIdentifier = identifier.trim();

  if (!trimmedIdentifier) {
    errors.identifier = "Enter your username or email.";
  } else if (trimmedIdentifier.length < 3) {
    errors.identifier = "Username or email must be at least 3 characters.";
  }

  if (!password) {
    errors.password = "Enter your password.";
  } else if (password.length < 6) {
    errors.password = "Password must be at least 6 characters.";
  }

  return errors;
}

export function LoginForm() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors = validate(identifier, password);
    setErrors(nextErrors);
    setMessage(null);

    if (Object.keys(nextErrors).length > 0) return;

    // Authentication is intentionally not implemented in this frontend build.
    // Connect this submit handler to the approved admin session endpoint.
    setMessage("Sign-in is not available in this build.");
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <div className="form-field">
        <label htmlFor="admin-identifier">Username or email</label>
        <input
          id="admin-identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          value={identifier}
          onChange={(event) => {
            setIdentifier(event.target.value);
            if (errors.identifier) {
              setErrors((current) => ({ ...current, identifier: undefined }));
            }
          }}
          aria-invalid={Boolean(errors.identifier)}
          aria-describedby={
            errors.identifier ? "admin-identifier-error" : undefined
          }
          placeholder="Enter admin username or email"
        />
        {errors.identifier ? (
          <p className="field-error" id="admin-identifier-error">
            {errors.identifier}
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
          />
          <button
            className="password-toggle"
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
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

      <button className="primary-button login-submit" type="submit">
        Sign in
      </button>

      {message ? (
        <p className="form-notice" role="status">
          {message}
        </p>
      ) : null}
    </form>
  );
}
