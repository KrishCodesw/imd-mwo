import { describe, expect, it } from "vitest";
import { validateLogin } from "./validation";

describe("validateLogin", () => {
  it("accepts a valid email and password", () => {
    expect(validateLogin("admin@mwo.local", "secret123")).toEqual({});
  });

  it("trims the email before validating", () => {
    expect(validateLogin("  admin@mwo.local  ", "secret123")).toEqual({});
  });

  it("requires an email", () => {
    expect(validateLogin("", "secret123")).toEqual({
      email: "Enter your email address.",
    });
  });

  it("rejects a malformed email", () => {
    expect(validateLogin("admin", "secret123")).toEqual({
      email: "Enter a valid email address.",
    });
  });

  it("requires a password", () => {
    expect(validateLogin("admin@mwo.local", "")).toEqual({
      password: "Enter your password.",
    });
  });

  it("rejects a short password", () => {
    expect(validateLogin("admin@mwo.local", "123")).toEqual({
      password: "Password must be at least 6 characters.",
    });
  });
});
