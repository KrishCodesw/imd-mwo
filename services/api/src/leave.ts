import type { FastifyInstance, FastifyReply } from "fastify";
import { Prisma, type PrismaClient, LeaveStatus as PrismaLeaveStatus } from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { sendError, sendValidationError } from "./http/errors.js";
import { AppError } from "./http/errors.js";

const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "date must be a valid ISO date");

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM");

const createLeaveSchema = z.object({
  staff_id: z.string().trim().min(1),
  date: isoDateSchema,
  type: z.string().trim().min(1),
  remarks: z.string().trim().max(1000).optional(),
  source: z.string().trim().max(64).optional(),
}).strict();

const monthQuerySchema = z.object({ month: monthSchema });

type LeaveRequestRow = Prisma.LeaveRequestGetPayload<{
  include: {
    staff: true;
    typeRef: true;
    decisions: {
      orderBy: { decidedAt: "desc" };
    };
  };
}>;

type LeaveBlock = {
  staff_id: string;
  date: string;
  leave_type: string;
  vacated_duty: string | null;
  vacated_entry_id: string | null;
  location: string;
};

function sendNotFound(reply: FastifyReply, code: string, message: string) {
  return reply.code(404).send({ error: { code, message } });
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function isAdmin(authUser: { permissions: string[] }) {
  return authUser.permissions.includes(PERMISSIONS.STAFF_READ);
}

function canAccessStaff(authUser: { id: string; staffId: string | null; permissions: string[] }, targetStaffId: string) {
  if (isAdmin(authUser)) return true;
  return authUser.staffId !== null && authUser.staffId === targetStaffId;
}

function validateTransition(from: PrismaLeaveStatus, to: PrismaLeaveStatus): boolean {
  const allowed: Record<PrismaLeaveStatus, PrismaLeaveStatus[]> = {
    DRAFT: [PrismaLeaveStatus.SUBMITTED],
    SUBMITTED: [PrismaLeaveStatus.APPROVED, PrismaLeaveStatus.REJECTED, PrismaLeaveStatus.CANCELLED],
    APPROVED: [PrismaLeaveStatus.CANCELLED],
    REJECTED: [],
    CANCELLED: [],
  };
  return allowed[from]?.includes(to) ?? false;
}

export function registerLeaveRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  guards: AuthGuards,
) {
  // GET /api/leave/types — list active leave types
  app.get("/api/leave/types", {
    schema: {
      tags: ["Leave"],
      summary: "List active leave types",
      security: [{ bearerAuth: [] }],
    },
    preHandler: [guards.authenticate],
  }, async (request, reply) => {
    void request;
    void reply;
    const types = await prisma.leaveType.findMany({
      where: { active: true },
      select: { code: true, label: true, isSample: true },
      orderBy: [{ label: "asc" }],
    });
    return { types };
  });

  // POST /api/leave — create a draft leave request
  app.post("/api/leave", {
    schema: {
      tags: ["Leave"],
      summary: "Create a draft leave request",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["staff_id", "date", "type"],
        properties: {
          staff_id: { type: "string", minLength: 1 },
          date: { type: "string", format: "date" },
          type: { type: "string", minLength: 1 },
          remarks: { type: "string", maxLength: 1000 },
          source: { type: "string", maxLength: 64 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const body = createLeaveSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    if (!canAccessStaff(auth.user, body.data.staff_id)) {
      return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
    }

    const staff = await prisma.staff.findUnique({ where: { id: body.data.staff_id } });
    if (!staff) return sendNotFound(reply, "STAFF_NOT_FOUND", "The staff member does not exist.");

    const leaveType = await prisma.leaveType.findUnique({ where: { code: body.data.type } });
    if (!leaveType || !leaveType.active) {
      return sendError(reply, 400, "LEAVE_TYPE_NOT_ACTIVE", "The leave type is not active or does not exist.");
    }

    const leaveRequest = await prisma.leaveRequest.create({
      data: {
        staffId: body.data.staff_id,
        date: new Date(body.data.date + "T00:00:00.000Z"),
        type: body.data.type,
        status: PrismaLeaveStatus.DRAFT,
        appliedBy: auth.user.id,
        remarks: body.data.remarks ?? null,
        source: body.data.source ?? null,
      },
      include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
    });

    return reply.code(201).send({ leave: toLeaveResponse(leaveRequest) });
  });

  // GET /api/leave — list leave requests
  app.get("/api/leave", {
    schema: {
      tags: ["Leave"],
      summary: "List leave requests",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        properties: {
          staffId: { type: "string", minLength: 1 },
          status: { type: "string", enum: ["DRAFT", "SUBMITTED", "APPROVED", "REJECTED", "CANCELLED"] },
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_READ)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const query = z.object({
      staffId: z.string().min(1).optional(),
      status: z.nativeEnum(PrismaLeaveStatus).optional(),
      month: monthSchema.optional(),
    }).safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const filters: Prisma.LeaveRequestWhereInput = {};
    if (query.data.status) filters.status = query.data.status;

    if (query.data.month) {
      const [yearText, monthText] = query.data.month.split("-");
      const year = Number(yearText);
      const monthIndex = Number(monthText) - 1;
      filters.date = {
        gte: new Date(Date.UTC(year, monthIndex, 1)),
        lt: new Date(Date.UTC(year, monthIndex + 1, 1)),
      };
    }

    if (!isAdmin(auth.user)) {
      if (auth.user.staffId === null) {
        return { leaves: [] };
      }
      filters.staffId = auth.user.staffId;
    } else if (query.data.staffId) {
      filters.staffId = query.data.staffId;
    }

    const leaves = await prisma.leaveRequest.findMany({
      where: filters,
      include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
      orderBy: [{ date: "desc" }, { staffId: "asc" }],
    });

    return { leaves: leaves.map((l) => toLeaveResponse(l)) };
  });

  // GET /api/leave/:id — get one leave request
  app.get("/api/leave/:id", {
    schema: {
      tags: ["Leave"],
      summary: "Get one leave request",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_READ)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id: params.data.id },
      include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
    });
    if (!leaveRequest) return sendNotFound(reply, "LEAVE_NOT_FOUND", "The leave request does not exist.");

    if (!canAccessStaff(auth.user, leaveRequest.staffId)) {
      return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
    }

    return { leave: toLeaveResponse(leaveRequest) };
  });

  // POST /api/leave/:id/submit — DRAFT -> SUBMITTED
  app.post("/api/leave/:id/submit", {
    schema: {
      tags: ["Leave"],
      summary: "Submit a draft leave request",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    return await prisma.$transaction(async (tx) => {
      const leaveRequest = await tx.leaveRequest.findUnique({
        where: { id: params.data.id },
        include: { staff: true },
      });
      if (!leaveRequest) return sendNotFound(reply, "LEAVE_NOT_FOUND", "The leave request does not exist.");

      if (!canAccessStaff(auth.user, leaveRequest.staffId)) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }

      if (leaveRequest.status !== PrismaLeaveStatus.DRAFT) {
        return sendError(reply, 400, "INVALID_TRANSITION", "Only draft leave requests can be submitted.");
      }

      const updated = await tx.leaveRequest.update({
        where: { id: params.data.id },
        data: { status: PrismaLeaveStatus.SUBMITTED },
        include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
      });

      await tx.leaveDecision.create({
        data: {
          leaveRequestId: params.data.id,
          fromStatus: PrismaLeaveStatus.DRAFT,
          toStatus: PrismaLeaveStatus.SUBMITTED,
          decidedBy: auth.user.id,
          reason: "Submitted by staff member.",
        },
      });

      return { leave: toLeaveResponse(updated) };
    }) as unknown as { leave: ReturnType<typeof toLeaveResponse> };
  });

  // POST /api/leave/:id/approve — SUBMITTED -> APPROVED
  app.post("/api/leave/:id/approve", {
    schema: {
      tags: ["Leave"],
      summary: "Approve a submitted leave request",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_APPROVE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    return await prisma.$transaction(async (tx) => {
      const leaveRequest = await tx.leaveRequest.findUnique({
        where: { id: params.data.id },
        include: { staff: true },
      });
      if (!leaveRequest) return sendNotFound(reply, "LEAVE_NOT_FOUND", "The leave request does not exist.");

      if (leaveRequest.status !== PrismaLeaveStatus.SUBMITTED) {
        return sendError(reply, 400, "INVALID_TRANSITION", "Only submitted leave requests can be approved.");
      }

      // Look up roster entries for this staff + date to determine vacated duty.
      const start = new Date(leaveRequest.date);
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1));

      const rosterEntries = await tx.rosterEntry.findMany({
        where: {
          staffId: leaveRequest.staffId,
          date: { gte: start, lt: end },
        },
      });

      if (rosterEntries.length > 1) {
        throw new AppError(400, "AMBIGUOUS_VACATED_DUTY",
          "Multiple roster entries exist for this staff member on this date. An admin must resolve manually.");
      }

      let vacatedDuty: string | null = null;
      let vacatedEntryId: string | null = null;

      if (rosterEntries.length === 1) {
        vacatedDuty = rosterEntries[0]!.duty;
        vacatedEntryId = rosterEntries[0]!.id;
      }

      const updated = await tx.leaveRequest.update({
        where: { id: params.data.id },
        data: {
          status: PrismaLeaveStatus.APPROVED,
          decidedAt: new Date(),
          decidedBy: auth.user.id,
          vacatedDuty,
          vacatedEntryId,
        },
        include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
      });

      await tx.leaveDecision.create({
        data: {
          leaveRequestId: params.data.id,
          fromStatus: PrismaLeaveStatus.SUBMITTED,
          toStatus: PrismaLeaveStatus.APPROVED,
          decidedBy: auth.user.id,
          reason: "Leave approved.",
        },
      });

      return { leave: toLeaveResponse(updated) };
    }) as unknown as { leave: ReturnType<typeof toLeaveResponse> };
  });

  // POST /api/leave/:id/reject — SUBMITTED -> REJECTED
  app.post("/api/leave/:id/reject", {
    schema: {
      tags: ["Leave"],
      summary: "Reject a submitted leave request",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_APPROVE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    return await prisma.$transaction(async (tx) => {
      const leaveRequest = await tx.leaveRequest.findUnique({
        where: { id: params.data.id },
        include: { staff: true },
      });
      if (!leaveRequest) return sendNotFound(reply, "LEAVE_NOT_FOUND", "The leave request does not exist.");

      if (leaveRequest.status !== PrismaLeaveStatus.SUBMITTED) {
        return sendError(reply, 400, "INVALID_TRANSITION", "Only submitted leave requests can be rejected.");
      }

      const updated = await tx.leaveRequest.update({
        where: { id: params.data.id },
        data: {
          status: PrismaLeaveStatus.REJECTED,
          decidedAt: new Date(),
          decidedBy: auth.user.id,
        },
        include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
      });

      await tx.leaveDecision.create({
        data: {
          leaveRequestId: params.data.id,
          fromStatus: PrismaLeaveStatus.SUBMITTED,
          toStatus: PrismaLeaveStatus.REJECTED,
          decidedBy: auth.user.id,
          reason: "Leave rejected.",
        },
      });

      return { leave: toLeaveResponse(updated) };
    }) as unknown as { leave: ReturnType<typeof toLeaveResponse> };
  });

  // POST /api/leave/:id/cancel — SUBMITTED/APPROVED -> CANCELLED
  app.post("/api/leave/:id/cancel", {
    schema: {
      tags: ["Leave"],
      summary: "Cancel a leave request",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({ id: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    return await prisma.$transaction(async (tx) => {
      const leaveRequest = await tx.leaveRequest.findUnique({
        where: { id: params.data.id },
        include: { staff: true },
      });
      if (!leaveRequest) return sendNotFound(reply, "LEAVE_NOT_FOUND", "The leave request does not exist.");

      if (!canAccessStaff(auth.user, leaveRequest.staffId) && !isAdmin(auth.user)) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }

      if (!validateTransition(leaveRequest.status, PrismaLeaveStatus.CANCELLED)) {
        return sendError(reply, 400, "INVALID_TRANSITION",
          "This leave request cannot be cancelled in its current status.");
      }

      const updated = await tx.leaveRequest.update({
        where: { id: params.data.id },
        data: { status: PrismaLeaveStatus.CANCELLED },
        include: { staff: true, typeRef: true, decisions: { orderBy: { decidedAt: "desc" } } },
      });

      await tx.leaveDecision.create({
        data: {
          leaveRequestId: params.data.id,
          fromStatus: leaveRequest.status,
          toStatus: PrismaLeaveStatus.CANCELLED,
          decidedBy: auth.user.id,
          reason: "Leave cancelled.",
        },
      });

      return { leave: toLeaveResponse(updated) };
    }) as unknown as { leave: ReturnType<typeof toLeaveResponse> };
  });

  // GET /api/leave/blocks — approved leave blocks for Track C solver
  app.get("/api/leave/blocks", {
    schema: {
      tags: ["Leave"],
      summary: "Get approved leave blocks for a month",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_READ)],
  }, async (request, reply) => {
    const query = monthQuerySchema.safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const [yearText, monthText] = query.data.month.split("-");
    const year = Number(yearText);
    const monthIndex = Number(monthText) - 1;
    const start = new Date(Date.UTC(year, monthIndex, 1));
    const end = new Date(Date.UTC(year, monthIndex + 1, 1));

    const blocks = await prisma.leaveRequest.findMany({
      where: {
        status: PrismaLeaveStatus.APPROVED,
        date: { gte: start, lt: end },
      },
      include: { staff: true },
    });

    return { blocks: blocks.map((b): LeaveBlock => ({
      staff_id: b.staffId,
      date: dateKey(b.date),
      leave_type: b.type,
      vacated_duty: b.vacatedDuty,
      vacated_entry_id: b.vacatedEntryId,
      location: b.staff.groupName, // best-effort; roster entry location not stored on leave
    })) };
  });
}

function toLeaveResponse(row: LeaveRequestRow) {
  return {
    id: row.id,
    staff_id: row.staffId,
    staff_name: row.staff.name,
    date: dateKey(row.date),
    type: row.type,
    status: row.status,
    vacated_duty: row.vacatedDuty,
    vacated_entry_id: row.vacatedEntryId,
    decided_at: row.decidedAt?.toISOString() ?? null,
    decided_by: row.decidedBy ?? null,
    decision_reason: row.decisionReason ?? null,
    applied_at: row.appliedAt.toISOString(),
    applied_by: row.appliedBy,
    remarks: row.remarks ?? null,
    source: row.source ?? null,
    decisions: row.decisions.map((d) => ({
      id: d.id,
      from_status: d.fromStatus,
      to_status: d.toStatus,
      decided_by: d.decidedBy,
      decided_at: d.decidedAt.toISOString(),
      reason: d.reason ?? null,
    })),
  };
}
