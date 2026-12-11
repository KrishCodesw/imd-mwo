import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const secret = "test-only-access-token-secret-at-least-32-bytes-long";

describe("app configuration", () => {
  it("loads auth defaults", () => {
    const config = loadConfig({ ACCESS_TOKEN_SECRET: secret });

    expect(config.auth.accessTokenTtlSeconds).toBe(900);
    expect(config.auth.refreshTokenTtlDays).toBe(30);
    expect(config.auth.cookieName).toBe("mwo_refresh");
    expect(config.auth.cookieSecure).toBe(false);
    expect(config.corsOrigins).toEqual(["http://localhost:3000"]);
  });

  it("requires a sufficiently long access token secret", () => {
    expect(() => loadConfig({ ACCESS_TOKEN_SECRET: "short" })).toThrow(/at least 32/);
    expect(() => loadConfig({})).toThrow();
  });

  it("requires secure cookies in production", () => {
    expect(() => loadConfig({
      NODE_ENV: "production",
      ACCESS_TOKEN_SECRET: secret,
      COOKIE_SECURE: "false",
    })).toThrow(/COOKIE_SECURE/);

    const production = loadConfig({
      NODE_ENV: "production",
      ACCESS_TOKEN_SECRET: secret,
    });
    expect(production.auth.cookieSecure).toBe(true);
  });

  it("rejects SameSite=none without secure cookies", () => {
    expect(() => loadConfig({
      ACCESS_TOKEN_SECRET: secret,
      COOKIE_SAME_SITE: "none",
      COOKIE_SECURE: "false",
    })).toThrow(/SameSite|COOKIE_SECURE/i);
  });

  it("parses a comma-separated origin allow list", () => {
    const config = loadConfig({
      ACCESS_TOKEN_SECRET: secret,
      CORS_ORIGIN: "https://admin.example.org, https://staff.example.org",
    });

    expect(config.corsOrigins).toEqual([
      "https://admin.example.org",
      "https://staff.example.org",
    ]);
  });

  it("treats empty optional values as unset", () => {
    const config = loadConfig({
      ACCESS_TOKEN_SECRET: secret,
      CORS_ORIGIN: "",
      COOKIE_SECURE: "",
      COOKIE_DOMAIN: "",
    });

    expect(config.corsOrigins).toEqual(["http://localhost:3000"]);
    expect(config.auth.cookieSecure).toBe(false);
    expect(config.auth.cookieDomain).toBeUndefined();
  });
});
