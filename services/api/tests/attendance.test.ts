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

const presentStatus = { code: "present", label: "Present", active: true, sortOrder: 1, isSample: true };
const absentStatus = { code: "absent", label: "Absent", active: true, sortOrder: 2, isSample: true };

const recordRow = {
  id: "attendance-1",
  staffId: staff.id,
  date: new Date("2026-12-17T00:00:00.000Z"),
  status: "present",
  remark: null,
  recordedBy: "user-admin",
  recordedAt: new Date("2026-12-17T08:00:00.000Z"),
  updatedBy: null,
  updatedAt: new Date("2026-12-17T08:00:00.000Z"),
  statusRef: presentStatus,
};

const authUserAdmin = {
  id: "user-admin",
  email: "admin@mwo.local",
  name: "Admin",
  roleKey: "ADMIN",
  staffId: null,
  isActive: true,
  role: {
    key: "ADMIN",
    permissions: [
      { permission: { key: "attendance:read" } },
      { permission: { key: "attendance:write" } },
      { permission: { key: "attendance:manage" } },
    ],
  },
};

const authUserEmployee = {
  id: "user-employee",
  email: "employee@mwo.local",
  name: "Employee",
  roleKey: "EMPLOYEE",
  staffId: "aarti-thakur",
  isActive: true,
  role: {
    key: "EMPLOYEE",
    permissions: [{ permission: { key: "attendance:read" } }],
  },
};

const adminSession = {
  id: "session-admin",
  userId: authUserAdmin.id,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  user: authUserAdmin,
};

const employeeSession = {
  id: "session-employee",
  userId: authUserEmployee.id,
  revokedAt: null,
  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  user: authUserEmployee,
};

type MockOverrides = {
  statusFindUnique?: ReturnType<typeof vi.fn>;
  statusFindMany?: ReturnType<typeof vi.fn>;
  recordFindMany?: ReturnType<typeof vi.fn>;
  recordFindUnique?: ReturnType<typeof vi.fn>;
  recordFindFirst?: ReturnType<typeof vi.fn>;
  recordUpsert?: ReturnType<typeof vi.fn>;
  recordDelete?: ReturnType<typeof vi.fn>;
  staffFindUnique?: ReturnType<typeof vi.fn>;
  statusCreate?: ReturnType<typeof vi.fn>;
  statusUpdate?: ReturnType<typeof vi.fn>;
  statusDelete?: ReturnType<typeof vi.fn>;
  auditCreate?: ReturnType<typeof vi.fn>;
};

function makePrisma(overrides: MockOverrides = {}) {
  const statusFindUnique = overrides.statusFindUnique ?? vi.fn().mockResolvedValue(presentStatus);
  const statusFindMany = overrides.statusFindMany ?? vi.fn().mockResolvedValue([presentStatus, absentStatus]);
  const recordFindMany = overrides.recordFindMany ?? vi.fn().mockResolvedValue([recordRow]);
  const recordFindUnique = overrides.recordFindUnique ?? vi.fn().mockResolvedValue(null);
  const recordFindFirst = overrides.recordFindFirst ?? vi.fn().mockResolvedValue(null);
  const recordUpsert = overrides.recordUpsert ?? vi.fn().mockResolvedValue(recordRow);
  const recordDelete = overrides.recordDelete ?? vi.fn().mockResolvedValue(recordRow);
  const staffFindUnique = overrides.staffFindUnique ?? vi.fn().mockResolvedValue(staff);
  const statusCreate = overrides.statusCreate ?? vi.fn().mockResolvedValue({
    code: "training",
    label: "Training",
    active: true,
    sortOrder: 4,
    isSample: false,
  });
  const statusUpdate = overrides.statusUpdate ?? vi.fn().mockResolvedValue({ ...presentStatus, label: "P" });
  const statusDelete = overrides.statusDelete ?? vi.fn().mockResolvedValue(presentStatus);
  const auditCreate = overrides.auditCreate ?? vi.fn().mockResolvedValue({
    id: "audit-1",
    occurredAt: new Date("2026-12-17T08:00:00.000Z"),
    actorId: "user-admin",
    actorEmail: "admin@mwo.local",
    actorRole: "ADMIN",
    action: "ATTENDANCE_RECORDED",
    targetType: "attendance_record",
    targetId: "attendance-1",
    before: null,
    after: {},
    reason: null,
    source: "api",
  });

  const client = {
    staff: { findUnique: staffFindUnique },
    attendanceStatus: {
      findMany: statusFindMany,
      findUnique: statusFindUnique,
      create: statusCreate,
      update: statusUpdate,
      delete: statusDelete,
    },
    attendanceRecord: {
      findMany: recordFindMany,
      findUnique: recordFindUnique,
      findFirst: recordFindFirst,
      upsert: recordUpsert,
      delete: recordDelete,
    },
    auditEvent: { create: auditCreate },
    authSession: {
      findUnique: vi.fn().mockImplementation((args: { where: { id: string } }) => {
        if (args.where.id === adminSession.id) return Promise.resolve(adminSession);
        if (args.where.id === employeeSession.id) return Promise.resolve(employeeSession);
        return Promise.resolve(null);
      }),
    },
    $transaction: vi.fn().mockImplementation(async <T>(fn: (tx: unknown) => Promise<T>) => fn(client)),
    $disconnect: vi.fn(),
  };

  return {
    prisma: client as unknown as PrismaClient,
    spies: {
      statusFindUnique,
      statusFindMany,
      recordFindMany,
      recordFindUnique,
      recordFindFirst,
      recordUpsert,
      recordDelete,
      staffFindUnique,
      auditCreate,
    },
  };
}

describe("attendance API", () => {
  let app: FastifyInstance | undefined;
  let adminToken: string;
  let employeeToken: string;

  beforeAll(async () => {
    adminToken = await signAccessToken(
      { sub: authUserAdmin.id, sid: adminSession.id, role: "ADMIN" },
      {
        secret: config.auth.accessTokenSecret,
        issuer: config.auth.issuer,
        audience: config.auth.audience,
        ttlSeconds: config.auth.accessTokenTtlSeconds,
      },
    );
    employeeToken = await signAccessToken(
      { sub: authUserEmployee.id, sid: employeeSession.id, role: "EMPLOYEE" },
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

  async function build(overrides: MockOverrides = {}) {
    const mock = makePrisma(overrides);
    app = buildApp({ prisma: mock.prisma, config });
    await app.ready();
    return mock;
  }

  it("lists active statuses for an employee", async () => {
    await build();
    const response = await app!.inject({
      method: "GET",
      url: "/api/attendance/statuses",
      headers: { authorization: `Bearer ${employeeToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().statuses).toEqual([
      { code: "present", label: "Present", active: true, sort_order: 1, is_sample: true },
      { code: "absent", label: "Absent", active: true, sort_order: 2, is_sample: true },
    ]);
  });

  it("lists month attendance with status labels and no invented rows", async () => {
    const mock = await build();
    const response = await app!.inject({
      method: "GET",
      url: "/api/attendance?month=2026-12",
      headers: { authorization: `Bearer ${employeeToken}` },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      month: "2026-12",
      records: [
        {
          id: "attendance-1",
          staff_id: "aarti-thakur",
          date: "2026-12-17",
          status: "present",
          status_label: "Present",
          remark: null,
          recorded_by: "user-admin",
          recorded_at: "2026-12-17T08:00:00.000Z",
          updated_at: "2026-12-17T08:00:00.000Z",
        },
      ],
    });
    expect(mock.spies.recordFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          date: {
            gte: new Date("2026-12-01T00:00:00.000Z"),
            lt: new Date("2027-01-01T00:00:00.000Z"),
          },
        },
      }),
    );
  });

  it("rejects invalid month query", async () => {
    await build();
    const response = await app!.inject({
      method: "GET",
      url: "/api/attendance?month=2026-13",
      headers: { authorization: `Bearer ${employeeToken}` },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("allows an employee to read but not write attendance", async () => {
    await build();
    const write = await app!.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: { authorization: `Bearer ${employeeToken}` },
      payload: { staff_id: "aarti-thakur", date: "2026-12-17", status: "present" },
    });
    expect(write.statusCode).toBe(403);
    expect(write.json().error.code).toBe("FORBIDDEN");

    const clear = await app!.inject({
      method: "DELETE",
      url: "/api/attendance/aarti-thakur/2026-12-17",
      headers: { authorization: `Bearer ${employeeToken}` },
    });
    expect(clear.statusCode).toBe(403);
  });

  it("records attendance for an admin and writes an audit row", async () => {
    const mock = await build();
    const response = await app!.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-17",
        status: "present",
        remark: "On time",
      },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().record.status_label).toBe("Present");
    expect(mock.spies.recordUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { staffId_date: { staffId: "aarti-thakur", date: new Date("2026-12-17T00:00:00.000Z") } },
        create: expect.objectContaining({ recordedBy: "user-admin" }),
      }),
    );
    expect(mock.spies.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "ATTENDANCE_RECORDED",
          targetType: "attendance_record",
          scopeMonth: "2026-12",
        }),
      }),
    );
  });

  it("uses ATTENDANCE_UPDATED when correcting an existing record", async () => {
    const mock = await build({ recordFindUnique: vi.fn().mockResolvedValue(recordRow) });
    const response = await app!.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { staff_id: "aarti-thakur", date: "2026-12-17", status: "present" },
    });
    expect(response.statusCode).toBe(200);
    expect(mock.spies.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "ATTENDANCE_UPDATED" }) }),
    );
  });

  it("rejects an unknown or inactive status", async () => {
    await build({ statusFindUnique: vi.fn().mockResolvedValue({ ...presentStatus, active: false }) });
    const response = await app!.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { staff_id: "aarti-thakur", date: "2026-12-17", status: "present" },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("ATTENDANCE_STATUS_NOT_ACTIVE");
  });

  it("rejects an unknown staff member", async () => {
    await build({ staffFindUnique: vi.fn().mockResolvedValue(null) });
    const response = await app!.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { staff_id: "nobody", date: "2026-12-17", status: "present" },
    });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("STAFF_NOT_FOUND");
  });

  it("clears attendance idempotently and audits the clear", async () => {
    const mock = await build({ recordFindUnique: vi.fn().mockResolvedValue(recordRow) });
    const response = await app!.inject({
      method: "DELETE",
      url: "/api/attendance/aarti-thakur/2026-12-17",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(response.statusCode).toBe(204);
    expect(mock.spies.recordDelete).toHaveBeenCalled();
    expect(mock.spies.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: "ATTENDANCE_CLEARED" }) }),
    );

    await app!.close();

    const missing = await build({ recordFindUnique: vi.fn().mockResolvedValue(null) });
    const second = await app!.inject({
      method: "DELETE",
      url: "/api/attendance/aarti-thakur/2026-12-17",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(second.statusCode).toBe(204);
    expect(missing.spies.auditCreate).not.toHaveBeenCalled();
  });

  it("prevents deleting a status that has records", async () => {
    await build({ recordFindFirst: vi.fn().mockResolvedValue(recordRow) });
    const response = await app!.inject({
      method: "DELETE",
      url: "/api/attendance/statuses/present",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe("ATTENDANCE_STATUS_IN_USE");
  });
});
