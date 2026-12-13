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

const otherStaff = {
  id: "avinash-sarvekar",
  name: "Avinash Sarvekar",
  designation: "Meteorologist-A",
  groupName: "Meteorologist",
  active: true,
};

const leaveType = {
  id: "leave-type-1",
  code: "Casual Leave",
  label: "Casual Leave",
  isSample: true,
  active: true,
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
      { permission: { key: "roster:read" } },
      { permission: { key: "roster:write" } },
      { permission: { key: "staff:read" } },
      { permission: { key: "leave:read" } },
      { permission: { key: "leave:write" } },
      { permission: { key: "leave:approve" } },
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
    permissions: [
      { permission: { key: "roster:read" } },
      { permission: { key: "staff:read:self" } },
      { permission: { key: "session:manage:self" } },
      { permission: { key: "leave:read" } },
      { permission: { key: "leave:write" } },
    ],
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

const leaveRequestRow = {
  id: "leave-1",
  staffId: staff.id,
  date: new Date("2026-11-12T00:00:00.000Z"),
  type: "Casual Leave",
  status: "DRAFT" as const,
  vacatedDuty: null,
  vacatedEntryId: null,
  decidedAt: null,
  decidedBy: null,
  decisionReason: null,
  appliedAt: new Date("2026-11-10T00:00:00.000Z"),
  appliedBy: authUserAdmin.id,
  remarks: null,
  source: null,
  staff,
  typeRef: leaveType,
  decisions: [],
};

const rosterEntryRow = {
  id: "entry-1",
  staffId: staff.id,
  date: new Date("2026-11-12T00:00:00.000Z"),
  location: "MWO",
  duty: "M",
  source: "roster",
  staff,
};

type TxMock = {
  leaveRequest: {
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
  leaveDecision: {
    create: ReturnType<typeof vi.fn>;
  };
  rosterEntry: {
    findMany: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
};

function makePrisma(overrides: {
  leaveType?: Partial<{ findUnique: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn> }>;
  leaveRequest?: Partial<{ findUnique: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> }>;
  leaveDecision?: Partial<{ create: ReturnType<typeof vi.fn> }>;
  rosterEntry?: Partial<{ findMany: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> }>;
  staff?: Partial<{ findUnique: ReturnType<typeof vi.fn> }>;
} = {}) {
  // Create all spies once so they are shared between top-level and $transaction
  const leaveTypeFindUnique = overrides.leaveType?.findUnique ?? vi.fn().mockResolvedValue(leaveType);
  const leaveTypeFindMany = overrides.leaveType?.findMany ?? vi.fn().mockResolvedValue([leaveType]);
  const leaveRequestFindUnique = overrides.leaveRequest?.findUnique ?? vi.fn().mockResolvedValue(leaveRequestRow);
  const leaveRequestFindMany = overrides.leaveRequest?.findMany ?? vi.fn().mockResolvedValue([]);
  const leaveRequestCreate = overrides.leaveRequest?.create ?? vi.fn().mockResolvedValue(leaveRequestRow);
  const leaveRequestUpdate = overrides.leaveRequest?.update ?? vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "SUBMITTED" as const });
  const leaveRequestUpdateMany = overrides.leaveRequest?.updateMany ?? vi.fn().mockResolvedValue({ count: 1 });
  const leaveDecisionCreate = overrides.leaveDecision?.create ?? vi.fn().mockResolvedValue({});
  const rosterEntryFindMany = overrides.rosterEntry?.findMany ?? vi.fn().mockResolvedValue([]);
  const rosterEntryFindFirst = overrides.rosterEntry?.findFirst ?? vi.fn().mockResolvedValue(null);
  const rosterEntryCreate = overrides.rosterEntry?.create ?? vi.fn().mockResolvedValue(rosterEntryRow);
  const rosterEntryUpdate = overrides.rosterEntry?.update ?? vi.fn().mockResolvedValue(rosterEntryRow);
  const rosterEntryDelete = overrides.rosterEntry?.delete ?? vi.fn().mockResolvedValue(rosterEntryRow);
  const staffFindUnique = overrides.staff?.findUnique ?? vi.fn().mockResolvedValue(staff);

  return {
    leaveType: {
      findUnique: leaveTypeFindUnique,
      findMany: leaveTypeFindMany,
    },
    leaveRequest: {
      findUnique: leaveRequestFindUnique,
      findMany: leaveRequestFindMany,
      create: leaveRequestCreate,
      update: leaveRequestUpdate,
      updateMany: leaveRequestUpdateMany,
    },
    leaveDecision: {
      create: leaveDecisionCreate,
    },
    rosterEntry: {
      findMany: rosterEntryFindMany,
      findFirst: rosterEntryFindFirst,
      create: rosterEntryCreate,
      update: rosterEntryUpdate,
      delete: rosterEntryDelete,
    },
    staff: {
      findUnique: staffFindUnique,
    },
    user: {
      update: vi.fn().mockResolvedValue(authUserAdmin),
    },
    authSession: {
      findUnique: vi.fn().mockImplementation((args: { where: { id: string } }) => {
        if (args.where.id === adminSession.id) return Promise.resolve(adminSession);
        if (args.where.id === employeeSession.id) return Promise.resolve(employeeSession);
        return Promise.resolve(null);
      }),
    },
    $transaction: vi.fn().mockImplementation(async <T>(fn: (tx: TxMock) => Promise<T>) => {
      const tx = {
        leaveRequest: {
          findUnique: leaveRequestFindUnique,
          findMany: leaveRequestFindMany,
          create: leaveRequestCreate,
          update: leaveRequestUpdate,
          updateMany: leaveRequestUpdateMany,
        },
        leaveDecision: {
          create: leaveDecisionCreate,
        },
        rosterEntry: {
          findMany: rosterEntryFindMany,
          findFirst: rosterEntryFindFirst,
          create: rosterEntryCreate,
          update: rosterEntryUpdate,
          delete: rosterEntryDelete,
        },
      };
      return fn(tx);
    }),
    $disconnect: vi.fn(),
  } as unknown as PrismaClient;
}

describe("leave API", () => {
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
    vi.restoreAllMocks();
  });

  function adminHeaders() {
    return { authorization: "Bearer " + adminToken };
  }

  function employeeHeaders() {
    return { authorization: "Bearer " + employeeToken };
  }

  describe("authentication", () => {
    it("requires authentication for all leave routes", async () => {
      app = buildApp({ prisma: makePrisma(), config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/types",
      });

      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe("AUTH_REQUIRED");
    });
  });

  describe("leave types", () => {
    it("lists active leave types", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/types",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().types).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: "Casual Leave", label: "Casual Leave", isSample: true }),
        ]),
      );
      expect(prisma.leaveType.findMany).toHaveBeenCalledWith({
        where: { active: true },
        select: { code: true, label: true, isSample: true },
        orderBy: [{ label: "asc" }],
      });
    });
  });

  describe("create leave request", () => {
    it("creates a draft leave request", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave",
        headers: adminHeaders(),
        payload: {
          staff_id: "aarti-thakur",
          date: "2026-11-12",
          type: "Casual Leave",
          remarks: "Personal reasons",
        },
      });

      expect(response.statusCode).toBe(201);
      expect(response.json().leave).toMatchObject({
        staff_id: "aarti-thakur",
        date: "2026-11-12",
        type: "Casual Leave",
        status: "draft",
      });
      expect(prisma.leaveRequest.create).toHaveBeenCalledOnce();
    });

    it("rejects leave for non-existent staff", async () => {
      const prisma = makePrisma({ staff: { findUnique: vi.fn().mockResolvedValue(null) } });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave",
        headers: adminHeaders(),
        payload: {
          staff_id: "unknown-staff",
          date: "2026-11-12",
          type: "Casual Leave",
        },
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("STAFF_NOT_FOUND");
    });

    it("rejects inactive leave type", async () => {
      const prisma = makePrisma({
        leaveType: { findUnique: vi.fn().mockResolvedValue(null) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave",
        headers: adminHeaders(),
        payload: {
          staff_id: "aarti-thakur",
          date: "2026-11-12",
          type: "Inactive Leave",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("LEAVE_TYPE_NOT_ACTIVE");
    });

    it("rejects invalid calendar date", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave",
        headers: adminHeaders(),
        payload: {
          staff_id: "aarti-thakur",
          date: "2026-11-31",
          type: "Casual Leave",
        },
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
    });

    it("employee cannot create leave for another staff member", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave",
        headers: employeeHeaders(),
        payload: {
          staff_id: "avinash-sarvekar",
          date: "2026-11-12",
          type: "Casual Leave",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    });
  });

  describe("submit leave request", () => {
    it("submits a draft leave request (DRAFT -> SUBMITTED)", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue(leaveRequestRow),
          update: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "SUBMITTED" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/submit",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.status).toBe("pending");
      expect(prisma.leaveDecision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fromStatus: "DRAFT",
            toStatus: "SUBMITTED",
          }),
        }),
      );
    });

    it("rejects submitting a non-draft leave request", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "SUBMITTED" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/submit",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_TRANSITION");
    });

    it("employee cannot submit another employee's leave", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            staffId: otherStaff.id,
          }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/submit",
        headers: employeeHeaders(),
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    });
  });

  describe("approve leave request", () => {
    it("approves a submitted leave request with no roster entry (vacatedDuty = null)", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "SUBMITTED" as const,
          }),
          update: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "APPROVED" as const,
            decidedAt: new Date(),
            decidedBy: authUserAdmin.id,
          }),
        },
        rosterEntry: { findMany: vi.fn().mockResolvedValue([]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.status).toBe("approved");
      expect(response.json().leave.vacated_duty).toBeNull();
      expect(prisma.leaveDecision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fromStatus: "SUBMITTED",
            toStatus: "APPROVED",
          }),
        }),
      );
    });

    it("approves leave and records vacated duty from single roster entry", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "SUBMITTED" as const,
          }),
          update: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "APPROVED" as const,
            vacatedDuty: "M",
            vacatedEntryId: "entry-1",
            decidedAt: new Date(),
            decidedBy: authUserAdmin.id,
          }),
        },
        rosterEntry: { findMany: vi.fn().mockResolvedValue([rosterEntryRow]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.vacated_duty).toBe("M");
      expect(response.json().leave.vacated_entry_id).toBe("entry-1");
      // The roster entry should NOT be deleted
      expect(prisma.rosterEntry.delete).not.toHaveBeenCalled();
    });

    it("rejects approving a non-submitted leave request", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "DRAFT" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_TRANSITION");
    });

    it("rejects double approval of already-approved leave", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "APPROVED" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_TRANSITION");
    });

    it("employee cannot approve leave", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: employeeHeaders(),
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    });

    it("returns 400 AMBIGUOUS_VACATED_DUTY for multiple roster entries", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "SUBMITTED" as const,
          }),
        },
        rosterEntry: { findMany: vi.fn().mockResolvedValue([rosterEntryRow, { ...rosterEntryRow, id: "entry-2", duty: "E" }]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/approve",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("AMBIGUOUS_VACATED_DUTY");
    });
  });

  describe("reject leave request", () => {
    it("rejects a submitted leave request (SUBMITTED -> REJECTED)", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "SUBMITTED" as const,
          }),
          update: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "REJECTED" as const,
            decidedAt: new Date(),
            decidedBy: authUserAdmin.id,
          }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/reject",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.status).toBe("rejected");
      expect(prisma.leaveDecision.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fromStatus: "SUBMITTED",
            toStatus: "REJECTED",
          }),
        }),
      );
    });

    it("employee cannot reject leave", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/reject",
        headers: employeeHeaders(),
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    });
  });

  describe("cancel leave request", () => {
    it("cancels a submitted leave request (SUBMITTED -> CANCELLED)", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "SUBMITTED" as const }),
          update: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "CANCELLED" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/cancel",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.status).toBe("cancelled");
    });

    it("cancels an approved leave request without restoring duty", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            status: "APPROVED" as const,
          }),
          update: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "CANCELLED" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/cancel",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.status).toBe("cancelled");
      // Duty is NOT restored - no roster entry update
      expect(prisma.rosterEntry.update).not.toHaveBeenCalled();
    });

    it("cannot cancel a draft leave request", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({ ...leaveRequestRow, status: "DRAFT" as const }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "POST",
        url: "/api/leave/leave-1/cancel",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_TRANSITION");
    });
  });

  describe("get leave request", () => {
    it("returns one leave request with decisions", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/leave-1",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leave.id).toBe("leave-1");
      expect(response.json().leave.decisions).toEqual([]);
    });

    it("returns 404 for non-existent leave request", async () => {
      const prisma = makePrisma({
        leaveRequest: { findUnique: vi.fn().mockResolvedValue(null) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/unknown",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("LEAVE_NOT_FOUND");
    });

    it("employee cannot read another employee's leave", async () => {
      const prisma = makePrisma({
        leaveRequest: {
          findUnique: vi.fn().mockResolvedValue({
            ...leaveRequestRow,
            staffId: otherStaff.id,
          }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/leave-1",
        headers: employeeHeaders(),
      });

      expect(response.statusCode).toBe(403);
      expect(response.json().error.code).toBe("FORBIDDEN");
    });
  });

  describe("list leave requests", () => {
    it("lists leave requests for admin", async () => {
      const prisma = makePrisma({
        leaveRequest: { findMany: vi.fn().mockResolvedValue([leaveRequestRow]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leaves).toHaveLength(1);
    });

    it("employee lists only their own leave", async () => {
      const prisma = makePrisma({
        leaveRequest: { findMany: vi.fn().mockResolvedValue([]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave",
        headers: employeeHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().leaves).toEqual([]);
    });
  });

  describe("leave blocks endpoint (for Track C solver)", () => {
    it("returns only approved leave blocks for a month", async () => {
      const approvedBlock = {
        ...leaveRequestRow,
        status: "APPROVED" as const,
        staff,
      };
      const submittedBlock = {
        ...leaveRequestRow,
        status: "SUBMITTED" as const,
        staff,
      };

      // Mock findMany to filter by APPROVED status like the real database would
      const prisma = makePrisma({
        leaveRequest: {
          findMany: vi.fn().mockImplementation((args: { where?: { status?: string } }) => {
            const all = [approvedBlock, submittedBlock];
            if (args?.where?.status === "APPROVED") {
              return Promise.resolve(all.filter((b: { status: string }) => b.status === "APPROVED"));
            }
            return Promise.resolve(all);
          }),
        },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/blocks?month=2026-11",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      const blocks = response.json().blocks;
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toMatchObject({
        staff_id: "aarti-thakur",
        date: "2026-11-12",
        type: "Casual Leave",
        vacated_duty: null,
      });
    });

    it("returns empty array for month with no approved leave", async () => {
      const prisma = makePrisma({
        leaveRequest: { findMany: vi.fn().mockResolvedValue([]) },
      });
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/blocks?month=2026-12",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().blocks).toEqual([]);
    });

    it("rejects invalid month format", async () => {
      const prisma = makePrisma();
      app = buildApp({ prisma, config });

      const response = await app.inject({
        method: "GET",
        url: "/api/leave/blocks?month=2026-13",
        headers: adminHeaders(),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
    });
  });
});
