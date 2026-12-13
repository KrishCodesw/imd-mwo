import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { hashRefreshToken } from "../src/auth/sessions.js";
import { testConfig } from "./test-config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!testDatabaseUrl);
const config = testConfig();

let prisma: PrismaClient | undefined;
let app: FastifyInstance | undefined;

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const setCookie = response.headers["set-cookie"];
  const header = Array.isArray(setCookie) ? setCookie.join(";") : String(setCookie ?? "");
  const match = /mwo_refresh=([^;]+)/.exec(header);
  if (!match?.[1]) throw new Error("No refresh cookie in response: " + header);
  return decodeURIComponent(match[1]);
}

async function login(email: string, password: string) {
  return app!.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { "content-type": "application/json" },
    payload: { email, password },
  });
}

async function loginAsAdmin() {
  const response = await login("admin@test.local", "test-admin-password");
  expect(response.statusCode).toBe(200);
  return {
    response,
    accessToken: response.json().access_token as string,
    refreshToken: cookieFrom(response),
  };
}

integration("auth API PostgreSQL integration", () => {
  beforeAll(async () => {
    const databaseName = new URL(testDatabaseUrl!).pathname.slice(1);
    if (!/(^|[_-])test($|[_-])/i.test(databaseName)) {
      throw new Error("TEST_DATABASE_URL must use a database name that contains a separate 'test' segment.");
    }

    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.SEED_ADMIN_EMAIL = "admin@test.local";
    process.env.SEED_ADMIN_PASSWORD = "test-admin-password";
    process.env.SEED_EMPLOYEE_EMAIL = "employee@test.local";
    process.env.SEED_EMPLOYEE_PASSWORD = "test-employee-password";
    process.env.SEED_EMPLOYEE_STAFF_ID = "aarti-thakur";

    const repoRoot = new URL("../../..", import.meta.url);
    const npmCli = process.env.npm_execpath;
    if (!npmCli) throw new Error("Run integration tests through npm so npm_execpath is available.");
    const runWorkspaceScript = (script: string) => execFileSync(
      process.execPath,
      [npmCli, "run", script, "--workspace", "@imd-mwo/api"],
      {
        cwd: repoRoot,
        env: { ...process.env, DATABASE_URL: testDatabaseUrl },
        stdio: "inherit",
      },
    );

    // Resolve any previously failed migration so deploy can proceed cleanly
    try {
      runWorkspaceScript('prisma:migrate:resolve');
    } catch {
      // Ignore if no failed migration to resolve
    }

    runWorkspaceScript("prisma:migrate:deploy");
    runWorkspaceScript("db:seed");

    prisma = new PrismaClient();
    app = buildApp({ prisma, config });
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("seeds an admin and an employee with database roles", async () => {
    const admin = await login("admin@test.local", "test-admin-password");
    const employee = await login("employee@test.local", "test-employee-password");

    expect(admin.statusCode).toBe(200);
    expect(admin.json().user.role).toBe("ADMIN");
    expect(employee.statusCode).toBe(200);
    expect(employee.json().user.role).toBe("EMPLOYEE");
    expect(employee.json().user.staff_id).toBe("aarti-thakur");
  });

  it("stores refresh tokens only as hashes", async () => {
    const session = await loginAsAdmin();
    const row = await prisma!.authSession.findFirst({
      where: { userId: (await prisma!.user.findUnique({ where: { email: "admin@test.local" } }))!.id },
      orderBy: { createdAt: "desc" },
    });

    expect(row).not.toBeNull();
    expect(row!.tokenHash).not.toBe(session.refreshToken);
    expect(row!.tokenHash).toBe(hashRefreshToken(session.refreshToken));
  });

  it("rotates refresh tokens and detects replay", async () => {
    const session = await loginAsAdmin();

    const refreshed = await app!.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const rotatedToken = cookieFrom(refreshed);
    expect(rotatedToken).not.toBe(session.refreshToken);

    const replay = await app!.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(replay.statusCode).toBe(401);
    expect(replay.json().error.code).toBe("REFRESH_TOKEN_REUSED");

    const afterReuse = await app!.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: rotatedToken },
    });
    expect(afterReuse.statusCode).toBe(401);
  });

  it("revokes the session on logout and rejects the old access token", async () => {
    const session = await loginAsAdmin();

    const logout = await app!.inject({
      method: "POST",
      url: "/api/auth/logout",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(logout.statusCode).toBe(204);

    const me = await app!.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: "Bearer " + session.accessToken },
    });
    expect(me.statusCode).toBe(401);
    expect(me.json().error.code).toBe("SESSION_REVOKED");

    const refresh = await app!.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
    expect(refresh.json().error.code).toBe("SESSION_REVOKED");
  });

  it("restores a session after the app is recreated", async () => {
    const session = await loginAsAdmin();
    await app!.close();

    app = buildApp({ prisma: prisma!, config });
    await app.ready();

    const restored = await app.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(restored.statusCode).toBe(200);
    expect(restored.json().access_token).toEqual(expect.any(String));
  });

  it("rejects an expired session", async () => {
    const session = await loginAsAdmin();
    await prisma!.authSession.updateMany({
      where: { tokenHash: hashRefreshToken(session.refreshToken) },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const refresh = await app!.inject({
      method: "POST",
      url: "/api/auth/refresh",
      cookies: { mwo_refresh: session.refreshToken },
    });
    expect(refresh.statusCode).toBe(401);
    expect(refresh.json().error.code).toBe("SESSION_EXPIRED");
  });

  it("enforces role-based access against PostgreSQL", async () => {
    const employee = await login("employee@test.local", "test-employee-password");
    const employeeToken = employee.json().access_token as string;
    const admin = await loginAsAdmin();

    const ownRoster = await app!.inject({
      method: "GET",
      url: "/api/staff/aarti-thakur/roster?month=2026-10",
      headers: { authorization: "Bearer " + employeeToken },
    });
    expect(ownRoster.statusCode).toBe(200);

    const otherRoster = await app!.inject({
      method: "GET",
      url: "/api/staff/avinash-sarvekar/roster?month=2026-10",
      headers: { authorization: "Bearer " + employeeToken },
    });
    expect(otherRoster.statusCode).toBe(403);

    const anyRoster = await app!.inject({
      method: "GET",
      url: "/api/staff/avinash-sarvekar/roster?month=2026-10",
      headers: { authorization: "Bearer " + admin.accessToken },
    });
    expect(anyRoster.statusCode).toBe(200);

    const forbidden = await app!.inject({
      method: "POST",
      url: "/api/rosters/2026-12/entries",
      headers: { authorization: "Bearer " + employeeToken },
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-19",
        location: "MWO",
        duty: "TEST",
      },
    });
    expect(forbidden.statusCode).toBe(403);

    const allowedRead = await app!.inject({
      method: "GET",
      url: "/api/rosters/2026-10",
      headers: { authorization: "Bearer " + employeeToken },
    });
    expect(allowedRead.statusCode).toBe(200);

    const adminWrite = await app!.inject({
      method: "POST",
      url: "/api/rosters/2026-12/entries",
      headers: { authorization: "Bearer " + admin.accessToken },
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-19",
        location: "MWO",
        duty: "TEST",
      },
    });
    expect(adminWrite.statusCode).toBe(201);
    await prisma!.rosterEntry.delete({ where: { id: adminWrite.json().entry.id } });
  });

  it("lists and revokes the current user's sessions", async () => {
    const session = await loginAsAdmin();

    const list = await app!.inject({
      method: "GET",
      url: "/api/auth/sessions",
      headers: { authorization: "Bearer " + session.accessToken },
    });
    expect(list.statusCode).toBe(200);
    const current = list.json().sessions.find((item: { is_current: boolean }) => item.is_current);
    expect(current).toBeDefined();

    const revoke = await app!.inject({
      method: "DELETE",
      url: "/api/auth/sessions/" + current.id,
      headers: { authorization: "Bearer " + session.accessToken },
    });
    expect(revoke.statusCode).toBe(204);

    const me = await app!.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: "Bearer " + session.accessToken },
    });
    expect(me.statusCode).toBe(401);
  });

  it("never stores plaintext passwords", async () => {
    const user = await prisma!.user.findUnique({ where: { email: "admin@test.local" } });
    expect(user?.passwordHash).toEqual(expect.any(String));
    expect(user?.passwordHash).not.toContain("test-admin-password");
  });

  it("rejects malformed and missing credentials", async () => {
    const malformed = await app!.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "not-an-email", password: "x" },
    });
    expect(malformed.statusCode).toBe(400);

    const missing = await app!.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "admin@test.local", password: "wrong" },
    });
    expect(missing.statusCode).toBe(401);
    expect(missing.json().error.code).toBe("INVALID_CREDENTIALS");

    const noToken = await app!.inject({ method: "GET", url: "/api/auth/me" });
    expect(noToken.statusCode).toBe(401);
  });
});
