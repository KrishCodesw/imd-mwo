import type { AppConfig } from "../src/config.js";

const TEST_SECRET = "test-only-access-token-secret-at-least-32-bytes-long";

export function testConfig(overrides: Partial<AppConfig["auth"]> = {}): AppConfig {
  return {
    nodeEnv: "test",
    host: "127.0.0.1",
    port: 0,
    corsOrigins: ["http://localhost:3000"],
    trustProxy: false,
    docsEnabled: false,
    swapDetection: {
      enabled: true,
      requireSameDuty: true,
      requireDifferentDates: true,
    },
    auth: {
      accessTokenSecret: TEST_SECRET,
      issuer: "mwo-api",
      audience: "mwo-web",
      accessTokenTtlSeconds: 900,
      refreshTokenTtlDays: 30,
      cookieName: "mwo_refresh",
      cookieSecure: false,
      cookieSameSite: "lax",
      loginRateLimitMax: 100,
      loginRateLimitWindowSeconds: 900,
      scryptN: 1024,
      scryptR: 8,
      scryptP: 1,
      ...overrides,
    },
  };
}

export function testAuthorization(token: string): { authorization: string } {
  return { authorization: "Bearer " + token };
}
