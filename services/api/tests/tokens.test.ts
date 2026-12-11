import { describe, expect, it } from "vitest";
import {
  AccessTokenExpiredError,
  AccessTokenInvalidError,
  signAccessToken,
  verifyAccessToken,
} from "../src/auth/tokens.js";
import { testConfig } from "./test-config.js";

const config = testConfig();
const tokenConfig = {
  secret: config.auth.accessTokenSecret,
  issuer: config.auth.issuer,
  audience: config.auth.audience,
  ttlSeconds: 60,
};

describe("access tokens", () => {
  it("round-trips the user and session claims", async () => {
    const token = await signAccessToken(
      { sub: "user-1", sid: "session-1", role: "ADMIN" },
      tokenConfig,
    );

    await expect(verifyAccessToken(token, tokenConfig)).resolves.toMatchObject({
      sub: "user-1",
      sid: "session-1",
      role: "ADMIN",
    });
  });

  it("rejects an expired token", async () => {
    const token = await signAccessToken(
      { sub: "user-1", sid: "session-1", role: "ADMIN" },
      { ...tokenConfig, ttlSeconds: -120 },
    );

    await expect(verifyAccessToken(token, tokenConfig)).rejects.toBeInstanceOf(AccessTokenExpiredError);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signAccessToken(
      { sub: "user-1", sid: "session-1", role: "ADMIN" },
      { ...tokenConfig, secret: "a-different-secret-that-is-at-least-32-bytes" },
    );

    await expect(verifyAccessToken(token, tokenConfig)).rejects.toBeInstanceOf(AccessTokenInvalidError);
  });

  it("rejects a malformed token", async () => {
    await expect(verifyAccessToken("not-a-jwt", tokenConfig)).rejects.toBeInstanceOf(AccessTokenInvalidError);
  });
});
