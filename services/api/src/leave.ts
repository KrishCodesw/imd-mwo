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
  end_date: isoDateSchema.optional(),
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

function sendNotFound(reply: FastifyReply, code: string, message: string) {
  return reply.code(404).send({ error: { code, message } });
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function isAdmin(authUser: { role: string }) {
  return authUser.role === "ADMIN";
}

function canAccessStaff(authUser: { id: string; staffId: string | null; permissions: string[]; role: string }, targetStaffId: string) {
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

  // POST /api/leave/types — create a leave type (admin only)
  app.post("/api/leave/types", {
    schema: {
      tags: ["Leave"],
      summary: "Create a leave type",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["code", "label"],
        properties: {
          code: { type: "string", minLength: 1 },
          label: { type: "string", minLength: 1 },
          isSample: { type: "boolean" },
          active: { type: "boolean" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_APPROVE)],
  }, async (request, reply) => {
    const body = z.object({
      code: z.string().trim().min(1),
      label: z.string().trim().min(1),
      isSample: z.boolean().optional(),
      active: z.boolean().optional(),
    }).safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const existing = await prisma.leaveType.findUnique({ where: { code: body.data.code } });
    if (existing) return sendError(reply, 409, "LEAVE_TYPE_EXISTS", "Leave type already exists.");

    const leaveType = await prisma.leaveType.create({
      data: {
        code: body.data.code,
        label: body.data.label,
        isSample: body.data.isSample ?? false,
        active: body.data.active ?? true,
      },
    });
    return reply.code(201).send({ leaveType });
  });

  // PATCH /api/leave/types/:code — update a leave type (admin only)
  app.patch("/api/leave/types/:code", {
    schema: {
      tags: ["Leave"],
      summary: "Update a leave type",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["code"],
        properties: { code: { type: "string", minLength: 1 } },
      },
      body: {
        type: "object",
        additionalProperties: false,
        properties: {
          label: { type: "string", minLength: 1 },
          isSample: { type: "boolean" },
          active: { type: "boolean" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_APPROVE)],
  }, async (request, reply) => {
    const params = z.object({ code: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const body = z.object({
      label: z.string().trim().min(1).optional(),
      isSample: z.boolean().optional(),
      active: z.boolean().optional(),
    }).safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const existing = await prisma.leaveType.findUnique({ where: { code: params.data.code } });
    if (!existing) return sendError(reply, 404, "LEAVE_TYPE_NOT_FOUND", "Leave type not found.");

    const leaveType = await prisma.leaveType.update({
      where: { code: params.data.code },
      data: {
        label: body.data.label ?? existing.label,
        isSample: body.data.isSample ?? existing.isSample,
        active: body.data.active ?? existing.active,
      },
    });
    return { leaveType };
  });

  // DELETE /api/leave/types/:code — delete a leave type (admin only)
  app.delete("/api/leave/types/:code", {
    schema: {
      tags: ["Leave"],
      summary: "Delete a leave type",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["code"],
        properties: { code: { type: "string", minLength: 1 } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_APPROVE)],
  }, async (request, reply) => {
    const params = z.object({ code: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const existing = await prisma.leaveType.findUnique({ where: { code: params.data.code } });
    if (!existing) return sendError(reply, 404, "LEAVE_TYPE_NOT_FOUND", "Leave type not found.");

    // Check if any leave requests reference this type
    const hasRequests = await prisma.leaveRequest.findFirst({ where: { type: params.data.code } });
    if (hasRequests) return sendError(reply, 409, "LEAVE_TYPE_IN_USE", "Cannot delete a leave type that has existing leave requests.");

    await prisma.leaveType.delete({ where: { code: params.data.code } });
    return reply.code(204).send();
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
        endDate: body.data.end_date
          ? new Date(body.data.end_date + "T00:00:00.000Z")
          : null,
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

      try {
        const updated = await tx.leaveRequest.update({
          where: { id: params.data.id, status: PrismaLeaveStatus.DRAFT },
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
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          return sendError(reply, 400, "INVALID_TRANSITION", "Only draft leave requests can be submitted.");
        }
        throw error;
      }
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

      if (!canAccessStaff(auth.user, leaveRequest.staffId)) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }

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

      // Atomic update with status precondition to prevent concurrent double-write
      try {
        const updated = await tx.leaveRequest.update({
          where: { id: params.data.id, status: PrismaLeaveStatus.SUBMITTED },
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
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          return sendError(reply, 400, "INVALID_TRANSITION", "Only submitted leave requests can be approved.");
        }
        throw error;
      }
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

      try {
        const updated = await tx.leaveRequest.update({
          where: { id: params.data.id, status: PrismaLeaveStatus.SUBMITTED },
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
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          return sendError(reply, 400, "INVALID_TRANSITION", "Only submitted leave requests can be rejected.");
        }
        throw error;
      }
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

      try {
        const updated = await tx.leaveRequest.update({
          where: { id: params.data.id, status: leaveRequest.status },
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
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          return sendError(reply, 400, "INVALID_TRANSITION",
            "This leave request cannot be cancelled in its current status.");
        }
        throw error;
      }
    }) as unknown as { leave: ReturnType<typeof toLeaveResponse> };
  });

  // GET /api/leave/blocks — approved leave blocks for Track C solver
  // Multi-day leave requests are expanded into one block per date in range.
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
    const auth = request.auth!;
    const query = monthQuerySchema.safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const [yearText, monthText] = query.data.month.split("-");
    const year = Number(yearText);
    const monthIndex = Number(monthText) - 1;
    const monthStart = new Date(Date.UTC(year, monthIndex, 1));
    const monthEnd = new Date(Date.UTC(year, monthIndex + 1, 1));

    // Find approved leave requests that overlap the month:
    // start <= monthEnd AND (end_date IS NULL OR end_date >= monthStart)
    const filters: Prisma.LeaveRequestWhereInput = {
      status: PrismaLeaveStatus.APPROVED,
      date: { lt: monthEnd },
      OR: [
        { endDate: null },
        { endDate: { gte: monthStart } },
      ],
    };

    // Non-admin staff can only see their own leave blocks
    if (!isAdmin(auth.user) && auth.user.staffId !== null) {
      filters.staffId = auth.user.staffId;
    }

    const leaveRequests = await prisma.leaveRequest.findMany({
      where: filters,
      orderBy: [{ date: "asc" }, { staffId: "asc" }],
    });

    const blocks: Array<{
      staff_id: string;
      date: string;
      type: string;
      vacated_duty: string | null;
    }> = [];

    for (const leave of leaveRequests) {
      const startDate = new Date(Date.UTC(
        leave.date.getUTCFullYear(),
        leave.date.getUTCMonth(),
        leave.date.getUTCDate(),
      ));
      const endDate = leave.endDate
        ? new Date(Date.UTC(
            leave.endDate.getUTCFullYear(),
            leave.endDate.getUTCMonth(),
            leave.endDate.getUTCDate(),
          ))
        : startDate;

      // Clamp to the requested month
      let blockDate = new Date(startDate);
      if (blockDate < monthStart) blockDate = new Date(monthStart);
      const lastDate = endDate < monthEnd ? endDate : new Date(monthEnd);

      while (blockDate <= lastDate) {
        blocks.push({
          staff_id: leave.staffId,
          date: dateKey(blockDate),
          type: leave.type,
          vacated_duty: leave.vacatedDuty,
        });
        blockDate = new Date(Date.UTC(
          blockDate.getUTCFullYear(),
          blockDate.getUTCMonth(),
          blockDate.getUTCDate() + 1,
        ));
      }
    }

    return { blocks };
  });

  // GET /api/leave/balance — read-only leave balance (configurable, not auto-calculated)
  app.get("/api/leave/balance", {
    schema: {
      tags: ["Leave"],
      summary: "Get leave balance for a staff member",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        properties: {
          staffId: { type: "string", minLength: 1 },
          year: { type: "integer", minimum: 1900, maximum: 2100 },
          leaveType: { type: "string", minLength: 1 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.LEAVE_READ)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const query = z.object({
      staffId: z.string().min(1).optional(),
      year: z.coerce.number().int().min(1900).max(2100).optional(),
      leaveType: z.string().min(1).optional(),
    }).safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const targetStaffId = query.data.staffId ?? auth.user.staffId;

    if (!isAdmin(auth.user)) {
      if (auth.user.staffId === null) {
        return { balances: [] };
      }
      if (targetStaffId !== auth.user.staffId) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
    } else if (!targetStaffId) {
      return sendError(reply, 400, "VALIDATION_ERROR", "staffId is required for admin balance queries.");
    }

    const staff = await prisma.staff.findUnique({ where: { id: targetStaffId } });
    if (!staff) return sendNotFound(reply, "STAFF_NOT_FOUND", "The staff member does not exist.");

    const filters: Prisma.LeaveBalanceWhereInput = { staffId: targetStaffId };
    if (query.data.year) filters.year = query.data.year;
    if (query.data.leaveType) filters.leaveType = query.data.leaveType;

    const balances = await prisma.leaveBalance.findMany({
      where: filters,
      include: { typeRef: true },
      orderBy: [{ year: "asc" }, { leaveType: "asc" }],
    });

    return {
      staff_id: targetStaffId,
      staff_name: staff.name,
      balances: balances.map((b) => ({
        leave_type: b.leaveType,
        year: b.year,
        balance: b.balance,
      })),
    };
  });
}

function toLeaveResponse(row: LeaveRequestRow) {
  const statusMap: Record<string, string> = {
    DRAFT: "draft",
    SUBMITTED: "pending",
    APPROVED: "approved",
    REJECTED: "rejected",
    CANCELLED: "cancelled",
  };
  return {
    id: row.id,
    staff_id: row.staffId,
    date: dateKey(row.date),
    end_date: row.endDate ? dateKey(row.endDate) : null,
    type: row.type,
    status: statusMap[row.status] ?? row.status,
    vacated_duty: row.vacatedDuty,
    approved_by: row.decidedBy ?? null,
    decided_at: row.decidedAt?.toISOString() ?? null,
    decided_by: row.decidedBy ?? null,
    decision_reason: row.decisionReason ?? null,
    applied_at: row.appliedAt.toISOString(),
    applied_by: row.appliedBy,
    remarks: row.remarks ?? null,
    source: row.source ?? null,
    vacated_entry_id: row.vacatedEntryId,
    staff_name: row.staff.name,
    decisions: row.decisions.map((d) => ({
      id: d.id,
      from_status: statusMap[d.fromStatus] ?? d.fromStatus,
      to_status: statusMap[d.toStatus] ?? d.toStatus,
      decided_by: d.decidedBy,
      decided_at: d.decidedAt.toISOString(),
      reason: d.reason ?? null,
    })),
  };
}
