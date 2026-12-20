import type { FastifyInstance, FastifyReply } from "fastify";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { recordAuditEvent } from "./audit.js";
import { sendError, sendValidationError } from "./http/errors.js";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM");
const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "date must be a valid ISO date");

const upsertAttendanceSchema = z.object({
  staff_id: z.string().trim().min(1),
  date: isoDateSchema,
  status: z.string().trim().min(1),
  remark: z.string().trim().max(1000).optional(),
}).strict();

const statusParamsSchema = z.object({ code: z.string().min(1) });
const statusBodySchema = z.object({
  code: z.string().trim().min(1).max(64).optional(),
  label: z.string().trim().min(1).max(120).optional(),
  sort_order: z.number().int().min(0).max(10_000).optional(),
  active: z.boolean().optional(),
  is_sample: z.boolean().optional(),
}).strict();

type AttendanceRecordRow = Prisma.AttendanceRecordGetPayload<{
  include: { statusRef: true };
}>;

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function monthBounds(month: string) {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  return {
    start: new Date(Date.UTC(year, monthIndex, 1)),
    end: new Date(Date.UTC(year, monthIndex + 1, 1)),
  };
}

function toAttendanceResponse(row: AttendanceRecordRow) {
  return {
    id: row.id,
    staff_id: row.staffId,
    date: dateKey(row.date),
    status: row.status,
    status_label: row.statusRef.label,
    remark: row.remark ?? null,
    recorded_by: row.recordedBy,
    recorded_at: row.recordedAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

function toAuditPayload(row: AttendanceRecordRow) {
  return {
    staff_id: row.staffId,
    date: dateKey(row.date),
    status: row.status,
    remark: row.remark ?? null,
  };
}

function sendNotFound(reply: FastifyReply, code: string, message: string) {
  return reply.code(404).send({ error: { code, message } });
}

export function registerAttendanceRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  guards: AuthGuards,
) {
  // GET /api/attendance/statuses — active status catalog for labels and choices.
  app.get("/api/attendance/statuses", {
    schema: {
      tags: ["Attendance"],
      summary: "List active attendance statuses",
      security: [{ bearerAuth: [] }],
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_READ)],
  }, async () => {
    const statuses = await prisma.attendanceStatus.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: { code: true, label: true, active: true, sortOrder: true, isSample: true },
    });
    return {
      statuses: statuses.map((status) => ({
        code: status.code,
        label: status.label,
        active: status.active,
        sort_order: status.sortOrder,
        is_sample: status.isSample,
      })),
    };
  });

  // POST /api/attendance/statuses — add a configurable status (admin only).
  app.post("/api/attendance/statuses", {
    schema: {
      tags: ["Attendance"],
      summary: "Create an attendance status",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["code", "label"],
        properties: {
          code: { type: "string", minLength: 1 },
          label: { type: "string", minLength: 1 },
          sort_order: { type: "integer", minimum: 0 },
          active: { type: "boolean" },
          is_sample: { type: "boolean" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_MANAGE)],
  }, async (request, reply) => {
    const body = statusBodySchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);
    if (!body.data.code || !body.data.label) {
      return sendError(reply, 400, "VALIDATION_ERROR", "The request is not valid.");
    }

    const existing = await prisma.attendanceStatus.findUnique({ where: { code: body.data.code } });
    if (existing) {
      return sendError(reply, 409, "ATTENDANCE_STATUS_EXISTS", "Attendance status already exists.");
    }

    const status = await prisma.attendanceStatus.create({
      data: {
        code: body.data.code,
        label: body.data.label,
        sortOrder: body.data.sort_order ?? 0,
        active: body.data.active ?? true,
        isSample: body.data.is_sample ?? false,
      },
    });
    return reply.code(201).send({
      status: {
        code: status.code,
        label: status.label,
        active: status.active,
        sort_order: status.sortOrder,
        is_sample: status.isSample,
      },
    });
  });

  // PATCH /api/attendance/statuses/:code — relabel or deactivate (admin only).
  app.patch("/api/attendance/statuses/:code", {
    schema: {
      tags: ["Attendance"],
      summary: "Update an attendance status",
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
          sort_order: { type: "integer", minimum: 0 },
          active: { type: "boolean" },
          is_sample: { type: "boolean" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_MANAGE)],
  }, async (request, reply) => {
    const params = statusParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = z.object({
      label: z.string().trim().min(1).max(120).optional(),
      sort_order: z.number().int().min(0).max(10_000).optional(),
      active: z.boolean().optional(),
      is_sample: z.boolean().optional(),
    }).strict().safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const existing = await prisma.attendanceStatus.findUnique({ where: { code: params.data.code } });
    if (!existing) {
      return sendNotFound(reply, "ATTENDANCE_STATUS_NOT_FOUND", "Attendance status not found.");
    }

    const status = await prisma.attendanceStatus.update({
      where: { code: params.data.code },
      data: {
        label: body.data.label ?? existing.label,
        sortOrder: body.data.sort_order ?? existing.sortOrder,
        active: body.data.active ?? existing.active,
        isSample: body.data.is_sample ?? existing.isSample,
      },
    });
    return {
      status: {
        code: status.code,
        label: status.label,
        active: status.active,
        sort_order: status.sortOrder,
        is_sample: status.isSample,
      },
    };
  });

  // DELETE /api/attendance/statuses/:code — only when unused (admin only).
  app.delete("/api/attendance/statuses/:code", {
    schema: {
      tags: ["Attendance"],
      summary: "Delete an unused attendance status",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["code"],
        properties: { code: { type: "string", minLength: 1 } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_MANAGE)],
  }, async (request, reply) => {
    const params = statusParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const existing = await prisma.attendanceStatus.findUnique({ where: { code: params.data.code } });
    if (!existing) {
      return sendNotFound(reply, "ATTENDANCE_STATUS_NOT_FOUND", "Attendance status not found.");
    }
    const inUse = await prisma.attendanceRecord.findFirst({ where: { status: params.data.code } });
    if (inUse) {
      return sendError(reply, 409, "ATTENDANCE_STATUS_IN_USE",
        "Cannot delete an attendance status that has records.");
    }
    await prisma.attendanceStatus.delete({ where: { code: params.data.code } });
    return reply.code(204).send();
  });

  // GET /api/attendance?month=YYYY-MM — recorded attendance for the month.
  // Days with no row are NOT_RECORDED; they are never returned as present.
  app.get("/api/attendance", {
    schema: {
      tags: ["Attendance"],
      summary: "List recorded attendance for a month",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        required: ["month"],
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_READ)],
  }, async (request, reply) => {
    const query = z.object({ month: monthSchema }).safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);
    const { start, end } = monthBounds(query.data.month);
    const records = await prisma.attendanceRecord.findMany({
      where: { date: { gte: start, lt: end } },
      include: { statusRef: true },
      orderBy: [{ date: "asc" }, { staffId: "asc" }],
    });
    return {
      month: query.data.month,
      records: records.map(toAttendanceResponse),
    };
  });

  // PUT /api/attendance — record or correct attendance (admin only).
  app.put("/api/attendance", {
    schema: {
      tags: ["Attendance"],
      summary: "Record or update attendance",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["staff_id", "date", "status"],
        properties: {
          staff_id: { type: "string", minLength: 1 },
          date: { type: "string", format: "date" },
          status: { type: "string", minLength: 1 },
          remark: { type: "string", maxLength: 1000 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const body = upsertAttendanceSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const staff = await prisma.staff.findUnique({ where: { id: body.data.staff_id } });
    if (!staff) return sendNotFound(reply, "STAFF_NOT_FOUND", "The staff member does not exist.");

    const status = await prisma.attendanceStatus.findUnique({ where: { code: body.data.status } });
    if (!status || !status.active) {
      return sendError(reply, 400, "ATTENDANCE_STATUS_NOT_ACTIVE",
        "The attendance status is not active or does not exist.");
    }

    const date = new Date(body.data.date + "T00:00:00.000Z");
    const saved = await prisma.$transaction(async (tx) => {
      const existing = await tx.attendanceRecord.findUnique({
        where: { staffId_date: { staffId: body.data.staff_id, date } },
        include: { statusRef: true },
      });

      const record = await tx.attendanceRecord.upsert({
        where: { staffId_date: { staffId: body.data.staff_id, date } },
        update: {
          status: body.data.status,
          remark: body.data.remark ?? null,
          updatedBy: auth.user.id,
        },
        create: {
          staffId: body.data.staff_id,
          date,
          status: body.data.status,
          remark: body.data.remark ?? null,
          recordedBy: auth.user.id,
        },
        include: { statusRef: true },
      });

      await recordAuditEvent(tx, {
        actor: auth.user,
        action: existing ? "ATTENDANCE_UPDATED" : "ATTENDANCE_RECORDED",
        targetType: "attendance_record",
        targetId: record.id,
        scopeMonth: body.data.date.slice(0, 7),
        before: existing ? toAuditPayload(existing) : null,
        after: toAuditPayload(record),
      });

      return record;
    });

    return { record: toAttendanceResponse(saved) };
  });

  // DELETE /api/attendance/:staffId/:date — clear a record back to NOT_RECORDED.
  app.delete("/api/attendance/:staffId/:date", {
    schema: {
      tags: ["Attendance"],
      summary: "Clear recorded attendance",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["staffId", "date"],
        properties: {
          staffId: { type: "string", minLength: 1 },
          date: { type: "string", format: "date" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ATTENDANCE_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = z.object({
      staffId: z.string().min(1),
      date: isoDateSchema,
    }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const date = new Date(params.data.date + "T00:00:00.000Z");
    await prisma.$transaction(async (tx) => {
      const existing = await tx.attendanceRecord.findUnique({
        where: { staffId_date: { staffId: params.data.staffId, date } },
        include: { statusRef: true },
      });
      if (!existing) return;
      await tx.attendanceRecord.delete({
        where: { staffId_date: { staffId: params.data.staffId, date } },
      });
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "ATTENDANCE_CLEARED",
        targetType: "attendance_record",
        targetId: existing.id,
        scopeMonth: params.data.date.slice(0, 7),
        before: toAuditPayload(existing),
        after: null,
      });
    });

    return reply.code(204).send();
  });
}
