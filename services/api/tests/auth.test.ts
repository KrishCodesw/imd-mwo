import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { hashPassword } from "../src/auth/password.js";
import { signAccessToken } from "../src/auth/tokens.js";
import { testConfig } from "./test-config.js";

const config = testConfig();
let adminPasswordHash: string;

const adminUser = {
  id: "user-admin",
  email: "admin@mwo.local",
  name: "Admin",
  passwordHash: "",
  roleKey: "ADMIN",
  staffId: null,
  isActive: true,
  role: {
    key: "ADMIN",
    permissions: [
      { permission: { key: "roster:read" } },
      { permission: { key: "roster:write" } },
      { permission: { key: "staff:read" } },
      { permission: { key: "session:manage:self" } },
    ],
  },
};

const employeeUser = {
  id: "user-employee",
  email: "employee@mwo.local",
  name: "Employee",
  passwordHash: "",
  roleKey: "EMPLOYEE",
  staffId: "aarti-thakur",
  isActive: true,
  role: {
    key: "EMPLOYEE",
    permissions: [
      { permission: { key: "roster:read" } },
      { permission: { key: "staff:read:self" } },
      { permission: { key: "session:manage:self" } },
    ],
  },
};

function sessionFor(user: typeof adminUser | typeof employeeUser) {
  return {
    id: "session-1",
    userId: user.id,
    revokedAt: null as Date | null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    createdAt: new Date(),
    lastUsedAt: new Date(),
    userAgent: "vitest",
    user,
  };
}

function makePrisma(user: typeof adminUser | typeof employeeUser | null = adminUser) {
  return {
    user: {
      findUnique: vi.fn().mockResolvedValue(user),
      update: vi.fn().mockResolvedValue(user),
    },
    authSession: {
      create: vi.fn().mockResolvedValue({
        id: "session-created",
        userId: user?.id ?? "user-admin",
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      }),
      findUnique: vi.fn().mockResolvedValue(user ? sessionFor(user) : null),
      findMany: vi.fn().mockResolvedValue(user ? [sessionFor(user)] : []),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    rosterEntry: {
      create: vi.fn(),
    },
    $disconnect: vi.fn(),
  } as unknown as PrismaClient;
}

async function tokenFor(user: typeof adminUser | typeof employeeUser, ttlSeconds = 900) {
  return signAccessToken(
    { sub: user.id, sid: "session-1", role: user.roleKey },
    {
      secret: config.auth.accessTokenSecret,
      issuer: config.auth.issuer,
      audience: config.auth.audience,
      ttlSeconds,
    },
  );
}

describe("auth API", () => {
  let app: FastifyInstance | undefined;

  beforeAll(async () => {
    adminPasswordHash = await hashPassword("correct-password", {
      N: config.auth.scryptN,
      r: config.auth.scryptR,
      p: config.auth.scryptP,
    });
    adminUser.passwordHash = adminPasswordHash;
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("logs in with valid credentials and sets an HttpOnly refresh cookie", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "ADMIN@MWO.LOCAL", password: "correct-password" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().access_token).toEqual(expect.any(String));
    expect(response.json()).not.toHaveProperty("refresh_token");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json().user).toMatchObject({
      email: "admin@mwo.local",
      role: "ADMIN",
    });
    expect(prisma.authSession.create).toHaveBeenCalledOnce();
    expect(prisma.user.update).toHaveBeenCalledOnce();
    expect(response.headers["set-cookie"]).toContain("HttpOnly");
    expect(response.headers["set-cookie"]).toContain("Path=/api/auth");
    expect(response.headers["set-cookie"]).toContain("SameSite=Lax");
  });

  it("rejects a wrong password with a generic error", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "admin@mwo.local", password: "wrong-password" },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("INVALID_CREDENTIALS");
    expect(prisma.authSession.create).not.toHaveBeenCalled();
  });

  it("rejects an unknown email with the same generic error", async () => {
    const prisma = makePrisma(null);
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "unknown@mwo.local", password: "wrong-password" },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("INVALID_CREDENTIALS");
  });

  it("validates the login body", async () => {
    app = buildApp({ prisma: makePrisma(), config });

    const response = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "not-an-email" },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("returns the current user for a valid access token", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const token = await tokenFor(adminUser);

    const response = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: "Bearer " + token },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().user).toMatchObject({
      id: "user-admin",
      role: "ADMIN",
    });
  });

  it("rejects an expired access token", async () => {
    const expiredConfig = testConfig({ accessTokenTtlSeconds: -120 });
    app = buildApp({ prisma: makePrisma(), config: expiredConfig });
    const token = await signAccessToken(
      { sub: adminUser.id, sid: "session-1", role: "ADMIN" },
      {
        secret: expiredConfig.auth.accessTokenSecret,
        issuer: expiredConfig.auth.issuer,
        audience: expiredConfig.auth.audience,
        ttlSeconds: expiredConfig.auth.accessTokenTtlSeconds,
      },
    );

    const response = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: "Bearer " + token },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("ACCESS_TOKEN_EXPIRED");
  });

  it("rejects a token whose session has been revoked", async () => {
    const prisma = makePrisma();
    const session = sessionFor(adminUser);
    session.revokedAt = new Date();
    vi.mocked(prisma.authSession.findUnique).mockResolvedValue(session as never);
    app = buildApp({ prisma, config });
    const token = await tokenFor(adminUser);

    const response = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: "Bearer " + token },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("SESSION_REVOKED");
  });

  it("forbids an employee from writing roster entries", async () => {
    const prisma = makePrisma(employeeUser);
    app = buildApp({ prisma, config });
    const token = await tokenFor(employeeUser);

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-12/entries",
      headers: { authorization: "Bearer " + token },
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-01",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("FORBIDDEN");
    expect(prisma.rosterEntry.create).not.toHaveBeenCalled();
  });

  it("rate limits repeated login attempts", async () => {
    const prisma = makePrisma(null);
    app = buildApp({
      prisma,
      config: testConfig({ loginRateLimitMax: 1, loginRateLimitWindowSeconds: 60 }),
    });

    const first = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "unknown@mwo.local", password: "wrong" },
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "unknown@mwo.local", password: "wrong" },
    });

    expect(first.statusCode).toBe(401);
    expect(second.statusCode).toBe(429);
    expect(second.json().error.code).toBe("RATE_LIMITED");
  });

  it("logs out and clears the refresh cookie", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      cookies: { mwo_refresh: "a-refresh-token" },
    });

    expect(response.statusCode).toBe(204);
    expect(prisma.authSession.updateMany).toHaveBeenCalled();
    expect(response.headers["set-cookie"]).toContain("mwo_refresh=");
  });

  it("lists the signed-in user's sessions", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const token = await tokenFor(adminUser);

    const response = await app.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { authorization: "Bearer " + token },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().sessions).toEqual([
      expect.objectContaining({ id: "session-1", is_current: true }),
    ]);
  });
});
