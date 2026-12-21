import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { signAccessToken } from "../src/auth/tokens.js";
import { testConfig } from "./test-config.js";

const config = testConfig();

const staff = [
  { id: "aarti-thakur", name: "Aarti Thakur", designation: "Meteorologist-A", groupName: "Meteorologist", active: true },
  { id: "amit-kumar", name: "Amit Kumar", designation: "Meteorologist-A", groupName: "Meteorologist", active: true },
];

function sessionFor(role: "ADMIN" | "EMPLOYEE") {
  const permissions = role === "ADMIN"
    ? ["roster:read", "roster:write", "sheet:read", "sheet:generate", "audit:read", "leave:read"]
    : ["roster:read", "leave:read"];

  const user = {
    id: role === "ADMIN" ? "user-admin" : "user-employee",
    email: role.toLowerCase() + "@mwo.local",
    name: role,
    roleKey: role,
    staffId: null,
    isActive: true,
    role: {
      key: role,
      permissions: permissions.map((permission) => ({ permission: { key: permission } })),
    },
  };

  return {
    id: "session-" + role,
    userId: user.id,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    user,
  };
}

const adminSession = sessionFor("ADMIN");
const employeeSession = sessionFor("EMPLOYEE");

const rosterRows = [
  {
    id: "entry-1",
    staffId: "aarti-thakur",
    date: new Date("2026-10-29T00:00:00.000Z"),
    location: "MWO",
    duty: "E",
    source: "roster",
    staff: staff[0],
  },
  {
    id: "entry-2",
    staffId: "amit-kumar",
    date: new Date("2026-10-29T00:00:00.000Z"),
    location: "MWO",
    duty: "E",
    source: "roster",
    staff: staff[1],
  },
];

const generatedRow = {
  id: "sheet-1",
  month: "2026-10",
  sheetDate: new Date("2026-10-28T00:00:00.000Z"),
  location: null,
  generatedAt: new Date("2026-10-28T06:30:00.000Z"),
  generatedBy: "admin@mwo.local",
  rows: [{
    sheet_date: "2026-10-28",
    location: "MWO",
    date: "2026-10-29",
    name: "Aarti Thakur",
    designation: "Meteorologist-A",
    duty: "E",
    leave_type: null,
    remark: "",
    kind: "roster",
  }],
  warnings: [],
};

function makePrisma(overrides: {
  rosterEntryRows?: unknown[];
  leaveRows?: unknown[];
  dutyChangeRows?: unknown[];
  sheet?: unknown;
  events?: unknown[];
  decisions?: unknown[];
} = {}) {
  const createdAudit = vi.fn().mockImplementation((args: { data: Record<string, unknown> }) =>
    Promise.resolve({
      id: "audit-1",
      occurredAt: new Date("2026-10-28T06:30:00.000Z"),
      before: null,
      after: null,
      reason: null,
      source: "api",
      ...args.data,
    }));

  const prisma = {
    staff: {
      findMany: vi.fn().mockResolvedValue(staff),
      findUnique: vi.fn().mockResolvedValue(staff[0]),
    },
    user: { update: vi.fn().mockResolvedValue(adminSession.user) },
    authSession: {
      findUnique: vi.fn().mockImplementation((args: { where: { id: string } }) => {
        if (args.where.id === adminSession.id) return Promise.resolve(adminSession);
        if (args.where.id === employeeSession.id) return Promise.resolve(employeeSession);
        return Promise.resolve(null);
      }),
    },
    rosterEntry: {
      findMany: vi.fn().mockResolvedValue(overrides.rosterEntryRows ?? rosterRows),
      findFirst: vi.fn().mockResolvedValue(rosterRows[0]),
      create: vi.fn().mockResolvedValue(rosterRows[0]),
      update: vi.fn().mockResolvedValue(rosterRows[0]),
      delete: vi.fn().mockResolvedValue(rosterRows[0]),
    },
    leaveRequest: {
      findMany: vi.fn().mockResolvedValue(overrides.leaveRows ?? []),
    },
    leaveDecision: {
      findMany: vi.fn().mockResolvedValue(overrides.decisions ?? []),
    },
    dutyChange: {
      findMany: vi.fn().mockResolvedValue(overrides.dutyChangeRows ?? []),
    },
    generatedSheet: {
      findUnique: vi.fn().mockImplementation(() =>
        Promise.resolve(overrides.sheet === undefined ? generatedRow : overrides.sheet)),
      create: vi.fn().mockImplementation((args: { data: Record<string, unknown> }) =>
        Promise.resolve({
          ...generatedRow,
          id: "sheet-1",
          month: args.data.month,
          sheetDate: args.data.sheetDate,
          location: args.data.location,
          generatedBy: args.data.generatedBy,
          rows: args.data.rows,
          warnings: args.data.warnings,
        })),
    },
    auditEvent: {
      create: createdAudit,
      findMany: vi.fn().mockResolvedValue(overrides.events ?? []),
    },
    $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    $disconnect: vi.fn(),
  };

  return prisma as unknown as PrismaClient & typeof prisma;
}

describe("sheet and audit API", () => {
  let app: FastifyInstance | undefined;
  let tokens: { admin: string; employee: string };

  beforeAll(async () => {
    const options = {
      secret: config.auth.accessTokenSecret,
      issuer: config.auth.issuer,
      audience: config.auth.audience,
      ttlSeconds: config.auth.accessTokenTtlSeconds,
    };
    tokens = {
      admin: await signAccessToken({ sub: adminSession.userId, sid: adminSession.id, role: "ADMIN" }, options),
      employee: await signAccessToken({ sub: employeeSession.userId, sid: employeeSession.id, role: "EMPLOYEE" }, options),
    };
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function admin() {
    return { authorization: "Bearer " + tokens.admin };
  }

  function employee() {
    return { authorization: "Bearer " + tokens.employee };
  }

  it("requires authentication for sheet generation", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const response = await app.inject({ method: "POST", url: "/api/sheets/generate", payload: { month: "2026-10" } });
    expect(response.statusCode).toBe(401);
  });

  it("refuses sheet generation without sheet:generate", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const response = await app.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: employee(),
      payload: { month: "2026-10" },
    });
    expect(response.statusCode).toBe(403);
  });

  it("generates a stored sheet and records one audit row", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: admin(),
      payload: { month: "2026-10", sheet_date: "2026-10-28" },
    });

    expect(response.statusCode).toBe(201);
    const sheet = response.json().sheet;
    expect(sheet).toMatchObject({
      sheet_id: "sheet-1",
      sheet_date: "2026-10-28",
      month: "2026-10",
      generated_by: "admin@mwo.local",
    });
    expect(sheet.source).toEqual({
      rules_version: "docs/rules.md working baseline 1.0",
      roster_version: null,
      roster_month: "2026-10",
    });

    expect(prisma.auditEvent.create).toHaveBeenCalledOnce();
    expect(vi.mocked(prisma.auditEvent.create).mock.calls[0]![0].data).toMatchObject({
      action: "SHEET_GENERATED",
      targetType: "generated_sheet",
      targetId: "sheet-1",
      scopeMonth: "2026-10",
    });
  });

  it("replaces a roster row with an approved leave row in the generated sheet", async () => {
    const prisma = makePrisma({
      leaveRows: [{
        staffId: "amit-kumar",
        date: new Date("2026-10-29T00:00:00.000Z"),
        type: "Restricted Holiday",
        vacatedDuty: "E",
      }],
    });
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: admin(),
      payload: { month: "2026-10", sheet_date: "2026-10-28" },
    });

    expect(response.statusCode).toBe(201);
    const rows = response.json().sheet.rows as Array<{ name: string; kind: string; leave_type: string | null }>;
    expect(rows.filter((row) => row.name === "Amit Kumar")).toEqual([
      expect.objectContaining({ kind: "leave", leave_type: "Restricted Holiday" }),
    ]);
    expect(rows.filter((row) => row.name === "Aarti Thakur")).toEqual([
      expect.objectContaining({ kind: "roster", leave_type: null }),
    ]);
  });

  it("reads only approved leave when generating", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    await app.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: admin(),
      payload: { month: "2026-10" },
    });

    expect(vi.mocked(prisma.leaveRequest.findMany).mock.calls[0]![0]).toMatchObject({
      where: { status: "APPROVED" },
    });
  });

  it("returns 404 for an unknown sheet", async () => {
    app = buildApp({ prisma: makePrisma({ sheet: null }), config });
    const response = await app.inject({ method: "GET", url: "/api/sheets/nope", headers: admin() });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("SHEET_NOT_FOUND");
  });

  it("renders printable HTML without a signature block", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const response = await app.inject({ method: "GET", url: "/api/sheets/sheet-1/print", headers: admin() });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Aarti Thakur");
    expect(response.body).not.toContain("For Head");
  });

  it("submits a roster month and records the approval event", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-10/submissions",
      headers: admin(),
      payload: { note: "October approved" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().submission).toMatchObject({
      month: "2026-10",
      submitted_by: "admin@mwo.local",
      entry_count: 2,
      audit_event_id: "audit-1",
    });
    expect(vi.mocked(prisma.auditEvent.create).mock.calls[0]![0].data).toMatchObject({
      action: "ROSTER_SUBMITTED",
      targetType: "roster_month",
      targetId: "2026-10",
      scopeMonth: "2026-10",
      reason: "October approved",
    });
  });

  it("refuses submission without roster:write", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-10/submissions",
      headers: employee(),
      payload: {},
    });
    expect(response.statusCode).toBe(403);
  });

  it("lists stored audit rows and leave decisions in one history", async () => {
    const prisma = makePrisma({
      events: [{
        id: "audit-1",
        occurredAt: new Date("2026-10-28T06:30:00.000Z"),
        actorId: "user-admin",
        actorEmail: "admin@mwo.local",
        actorRole: "ADMIN",
        action: "ROSTER_SUBMITTED",
        targetType: "roster_month",
        targetId: "2026-10",
        before: null,
        after: { entry_count: 2 },
        reason: null,
        source: "api",
      }],
      decisions: [{
        id: "decision-1",
        leaveRequestId: "leave-1",
        fromStatus: "SUBMITTED",
        toStatus: "APPROVED",
        decidedBy: "user-admin",
        decidedAt: new Date("2026-10-29T06:00:00.000Z"),
        reason: null,
        leaveRequest: { staffId: "amit-kumar", date: new Date("2026-10-29T00:00:00.000Z"), type: "Casual Leave" },
      }],
    });
    app = buildApp({ prisma, config });

    const response = await app.inject({
      method: "GET",
      url: "/api/audit/events?month=2026-10",
      headers: admin(),
    });

    expect(response.statusCode).toBe(200);
    const events = response.json().events as Array<{ action: string; source: string }>;
    expect(events.map((event) => event.action)).toEqual(["leave_approved", "roster_submitted"]);
    expect(events[0]!.source).toBe("leave_decision");
    expect(events[1]!.source).toBe("api");
  });

  it("refuses the audit history without audit:read", async () => {
    app = buildApp({ prisma: makePrisma(), config });
    const response = await app.inject({ method: "GET", url: "/api/audit/events", headers: employee() });
    expect(response.statusCode).toBe(403);
  });
});
