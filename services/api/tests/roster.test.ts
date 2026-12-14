import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { signAccessToken } from "../src/auth/tokens.js";
import { testConfig } from "./test-config.js";

const config = testConfig();

const staff = {
  id: "aarti-thakur",
  name: "Aarti Thakur",
  designation: "Meteorologist-A",
  groupName: "Meteorologist",
  active: true,
};

const authUser = {
  id: "user-1",
  email: "admin@mwo.local",
  name: "Admin",
  roleKey: "ADMIN",
  staffId: null,
  isActive: true,
  role: {
    key: "ADMIN",
    permissions: [
      { permission: { key: "roster:read" } },
      { permission: { key: "roster:write" } },
      { permission: { key: "staff:read" } },
    ],
  },
};

const authSession = {
  id: "session-1",
  userId: authUser.id,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  user: authUser,
};

const rosterRow = {
  id: "entry-1",
  staffId: staff.id,
  date: new Date("2026-11-12T00:00:00.000Z"),
  location: "MWO",
  duty: "M",
  source: "override",
  staff,
};

function makePrisma() {
  const prisma = {
    staff: {
      findUnique: vi.fn().mockResolvedValue(staff),
      findMany: vi.fn().mockResolvedValue([staff]),
    },
    user: {
      update: vi.fn().mockResolvedValue(authUser),
    },
    authSession: {
      findUnique: vi.fn().mockResolvedValue(authSession),
    },
    rosterEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(rosterRow),
      create: vi.fn().mockResolvedValue(rosterRow),
      update: vi.fn().mockResolvedValue({ ...rosterRow, duty: "E" }),
      delete: vi.fn().mockResolvedValue(rosterRow),
    },
    auditEvent: {
      create: vi.fn().mockImplementation((args: { data: Record<string, unknown> }) =>
        Promise.resolve({
          id: "audit-1",
          occurredAt: new Date("2026-11-12T06:00:00.000Z"),
          actorId: "user-1",
          actorEmail: "admin@mwo.local",
          actorRole: "ADMIN",
          before: null,
          after: null,
          reason: null,
          source: "api",
          ...args.data,
        })),
      findMany: vi.fn().mockResolvedValue([]),
    },
    leaveDecision: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    generatedSheet: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    },
    $disconnect: vi.fn(),
  } as unknown as PrismaClient & {
    $transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>;
  };

  (prisma as unknown as Record<string, unknown>).$transaction = vi.fn()
    .mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma));

  return prisma;
}

describe("roster API", () => {
  let app: FastifyInstance | undefined;
  let token: string;

  beforeAll(async () => {
    token = await signAccessToken(
      { sub: authUser.id, sid: authSession.id, role: "ADMIN" },
      {
        secret: config.auth.accessTokenSecret,
        issuer: config.auth.issuer,
        audience: config.auth.audience,
        ttlSeconds: config.auth.accessTokenTtlSeconds,
      },
    );
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function headers() {
    return { authorization: "Bearer " + token };
  }

  it("requires authentication", async () => {
    app = buildApp({ prisma: makePrisma(), config });

    const response = await app.inject({ method: "GET", url: "/api/rosters/2026-11" });

    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("AUTH_REQUIRED");
  });

  it("returns an empty month in the roster contract shape", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "GET",
      url: "/api/rosters/2026-11",
      headers: headers(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ month: "2026-11", days: [] });
    expect(prisma.rosterEntry.findMany).toHaveBeenCalledOnce();
  });

  it("groups roster entries by date and location", async () => {
    const prisma = makePrisma();
    vi.mocked(prisma.rosterEntry.findMany).mockResolvedValueOnce([rosterRow] as never);
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "GET",
      url: "/api/rosters/2026-11",
      headers: headers(),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().days).toEqual([{
      date: "2026-11-12",
      location: "MWO",
      entries: [{
        id: "entry-1",
        staff_id: "aarti-thakur",
        name: "Aarti Thakur",
        designation: "Meteorologist-A",
        group: "Meteorologist",
        duty: "M",
        source: "override",
      }],
    }]);
  });

  it("rejects an invalid month", async () => {
    app = buildApp({ prisma: makePrisma(), config });

    const response = await app.inject({
      method: "GET",
      url: "/api/rosters/2026-13",
      headers: headers(),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
    expect(response.json().error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: expect.any(String), message: expect.any(String) })]),
    );
  });

  it("delegates non-validation errors to Fastify's default handler", async () => {
    const prisma = makePrisma();
    vi.mocked(prisma.rosterEntry.findMany).mockRejectedValueOnce(new Error("database unavailable"));
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "GET",
      url: "/api/rosters/2026-11",
      headers: headers(),
    });

    expect(response.statusCode).toBe(500);
  });

  it("rejects an entry outside the requested month", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-11/entries",
      headers: headers(),
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-01",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("DATE_OUTSIDE_MONTH");
    expect(prisma.rosterEntry.create).not.toHaveBeenCalled();
  });

  it("rejects invalid calendar dates", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-11/entries",
      headers: headers(),
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-11-31",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("creates an override after validating the staff member and date", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-11/entries",
      headers: headers(),
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-11-12",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().entry).toMatchObject({
      staff_id: "aarti-thakur",
      date: "2026-11-12",
      location: "MWO",
      duty: "M",
      source: "override",
    });
    expect(prisma.rosterEntry.create).toHaveBeenCalledOnce();
  });

  it("returns 404 when a staff member does not exist", async () => {
    const prisma = makePrisma();
    vi.mocked(prisma.staff.findUnique).mockResolvedValueOnce(null);
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "GET",
      url: "/api/staff/unknown/roster?month=2026-11",
      headers: headers(),
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("STAFF_NOT_FOUND");
  });

  it("updates an entry in the requested month", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "PATCH",
      url: "/api/rosters/2026-11/entries/entry-1",
      headers: headers(),
      payload: { duty: "E" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().entry.duty).toBe("E");
    expect(prisma.rosterEntry.update).toHaveBeenCalledOnce();
  });

  it("returns 404 when an update target does not exist", async () => {
    const prisma = makePrisma();
    vi.mocked(prisma.rosterEntry.findFirst).mockResolvedValueOnce(null);
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "PATCH",
      url: "/api/rosters/2026-11/entries/missing",
      headers: headers(),
      payload: { duty: "E" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("ROSTER_ENTRY_NOT_FOUND");
  });

  it("deletes an entry in the requested month", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "DELETE",
      url: "/api/rosters/2026-11/entries/entry-1",
      headers: headers(),
    });

    expect(response.statusCode).toBe(204);
    expect(prisma.rosterEntry.delete).toHaveBeenCalledOnce();
  });
});
