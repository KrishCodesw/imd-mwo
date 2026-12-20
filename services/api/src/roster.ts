import type { FastifyInstance, FastifyReply } from "fastify";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { recordAuditEvent } from "./audit.js";
import {
  buildRosterWorkbook,
  ROSTER_EXPORT_MIME,
  rosterExportFilename,
  type RosterExportEntry,
} from "./excel.js";
import { sendError } from "./http/errors.js";
import {
  type RosterEntry,
  type StaffMember,
  type ValidationResult,
  validateRoster,
} from "@imd-mwo/solver";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM");
const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "date must be a valid ISO date");

const monthParamsSchema = z.object({ month: monthSchema });
const staffParamsSchema = z.object({ staffId: z.string().min(1) });
const staffRosterQuerySchema = z.object({ month: monthSchema });
const createEntrySchema = z.object({
  staff_id: z.string().trim().min(1),
  date: isoDateSchema,
  location: z.enum(["MWO", "Juhu"]),
  duty: z.string().trim().min(1).max(32),
}).strict();
const updateEntrySchema = z.object({
  duty: z.string().trim().min(1).max(32),
  location: z.enum(["MWO", "Juhu"]).optional(),
}).strict();

type RosterRow = Prisma.RosterEntryGetPayload<{ include: { staff: true } }>;

function sendValidationError(reply: FastifyReply, issues: z.ZodIssue[]) {
  return reply.code(400).send({
    error: {
      code: "VALIDATION_ERROR",
      message: "The request is not valid.",
      details: issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    },
  });
}

function sendNotFound(reply: FastifyReply, code: string, message: string) {
  return reply.code(404).send({ error: { code, message } });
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

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function toRosterView(month: string, rows: RosterRow[]) {
  const days = new Map<string, {
    date: string;
    location: string;
    entries: Array<{
      id: string;
      staff_id: string;
      name: string;
      designation: string;
      group: string;
      duty: string;
      source: string;
    }>;
  }>();

  for (const row of rows) {
    const date = dateKey(row.date);
    const key = date + "::" + row.location;
    const day = days.get(key) ?? { date, location: row.location, entries: [] };
    day.entries.push({
      id: row.id,
      staff_id: row.staffId,
      name: row.staff.name,
      designation: row.staff.designation,
      group: row.staff.groupName,
      duty: row.duty,
      source: row.source,
    });
    days.set(key, day);
  }

  return {
    month,
    days: [...days.values()]
      .sort((left, right) => left.date.localeCompare(right.date) || left.location.localeCompare(right.location))
      .map((day) => ({
        ...day,
        entries: day.entries.sort((left, right) => left.staff_id.localeCompare(right.staff_id)),
      })),
  };
}

/** Flattens roster rows into the cells the Excel export needs. */
function toRosterExportEntries(rows: RosterRow[]): RosterExportEntry[] {
  return rows.map((row) => ({
    staff_id: row.staffId,
    name: row.staff.name,
    designation: row.staff.designation,
    group: row.staff.groupName,
    date: dateKey(row.date),
    location: row.location,
    duty: row.duty,
  }));
}

/** Values recorded in the audit trail for a roster entry. */
function entryAuditPayload(row: {
  staffId: string;
  date: Date;
  location: string;
  duty: string;
  source: string;
}) {
  return {
    staff_id: row.staffId,
    date: dateKey(row.date),
    location: row.location,
    duty: row.duty,
    source: row.source,
  };
}

function entryResponse(row: RosterRow) {  return {
    id: row.id,
    staff_id: row.staffId,
    date: dateKey(row.date),
    location: row.location,
    duty: row.duty,
    source: row.source,
    name: row.staff.name,
    designation: row.staff.designation,
    group: row.staff.groupName,
  };
}

function isRecordNotFound(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

function toValidationEntries(rows: RosterRow[]): RosterEntry[] {
  return rows.map((row) => ({
    staff_id: row.staffId,
    date: dateKey(row.date),
    duty: row.duty,
    location: row.location,
  }));
}

function toValidationStaff(
  staffRows: Array<{ id: string; name: string; designation: string; groupName: string }>,
): StaffMember[] {
  return staffRows.map((row) => ({
    id: row.id,
    name: row.name,
    designation: row.designation,
    group: row.groupName,
  }));
}

function sendValidationResults(
  reply: FastifyReply,
  results: ValidationResult[],
): FastifyReply {
  const failures = results.filter((r) => r.severity === "FAIL");
  if (failures.length === 0) {
    return reply;
  }
  return reply.code(400).send({
    error: {
      code: "VALIDATION_ERROR",
      message: "Roster change violates one or more validation rules.",
      details: failures.map((r) => ({
        rule_id: r.rule_id,
        rule: r.rule,
        severity: r.severity,
        staff_id: r.staff_id,
        date: r.date,
        duty: r.duty,
        location: r.location,
        message: r.message,
      })),
    },
  });
}

export function registerRosterRoutes(app: FastifyInstance, prisma: PrismaClient, guards: AuthGuards) {
  app.get("/api/rosters/:month", {
    schema: {
      tags: ["Roster"],
      summary: "Get the roster for a month",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_READ)],
  }, async (request, reply) => {
    const params = monthParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const bounds = monthBounds(params.data.month);
    const rows = await prisma.rosterEntry.findMany({
      where: {
        date: { gte: bounds.start, lt: bounds.end },
        source: { not: "cancelled" },
      },
      include: { staff: true },
      orderBy: [{ date: "asc" }, { location: "asc" }, { staffId: "asc" }],
    });
    return toRosterView(params.data.month, rows);
  });

  // GET /api/rosters/:month/export.xlsx — the roster as a workbook, one
  // worksheet per duty location (SHEET-014). It reuses the same query and
  // ordering as the roster view, so the file cannot drift from the screen.
  app.get("/api/rosters/:month/export.xlsx", {
    schema: {
      tags: ["Roster"],
      summary: "Export the roster for a month as an Excel workbook",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_READ)],
  }, async (request, reply) => {
    const params = monthParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const month = params.data.month;
    const bounds = monthBounds(month);
    const rows = await prisma.rosterEntry.findMany({
      where: {
        date: { gte: bounds.start, lt: bounds.end },
        source: { not: "cancelled" },
      },
      include: { staff: true },
      orderBy: [{ date: "asc" }, { location: "asc" }, { staffId: "asc" }],
    });

    const workbook = await buildRosterWorkbook(toRosterExportEntries(rows), { month });

    return reply
      .header("content-type", ROSTER_EXPORT_MIME)
      .header("content-disposition", 'attachment; filename="' + rosterExportFilename(month) + '"')
      .send(workbook);
  });

  app.get("/api/staff/:staffId/roster", {
    schema: {
      tags: ["Roster"],
      summary: "Get one staff member's roster for a month",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["staffId"],
        properties: { staffId: { type: "string", minLength: 1 } },
      },
      querystring: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
    },
    preHandler: [guards.authenticate],
  }, async (request, reply) => {
    const params = staffParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const query = staffRosterQuerySchema.safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const auth = request.auth!;
    const canReadAnyStaff = auth.user.permissions.includes(PERMISSIONS.STAFF_READ);
    if (!canReadAnyStaff && auth.user.staffId !== params.data.staffId) {
      return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
    }

    const staff = await prisma.staff.findUnique({ where: { id: params.data.staffId } });
    if (!staff) return sendNotFound(reply, "STAFF_NOT_FOUND", "The staff member does not exist.");

    const bounds = monthBounds(query.data.month);
    const rows = await prisma.rosterEntry.findMany({
      where: {
        staffId: params.data.staffId,
        date: { gte: bounds.start, lt: bounds.end },
        source: { not: "cancelled" },
      },
      include: { staff: true },
      orderBy: [{ date: "asc" }, { location: "asc" }],
    });
    return toRosterView(query.data.month, rows);
  });

  app.get("/api/staff", {
    schema: {
      tags: ["Staff"],
      summary: "List staff members",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        properties: {
          active: { type: "boolean" },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.STAFF_READ)],
  }, async (request, reply) => {
    const query = z.object({
      active: z.coerce.boolean().optional(),
    }).safeParse(request.query);
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const filters: Prisma.StaffWhereInput = {};
    if (query.data.active !== undefined) {
      filters.active = query.data.active;
    }

    const staff = await prisma.staff.findMany({
      where: filters,
      select: {
        id: true,
        name: true,
        designation: true,
        groupName: true,
        active: true,
      },
      orderBy: [{ name: "asc" }],
    });

    return { staff };
  });

  app.post("/api/rosters/:month/entries", {
    schema: {
      tags: ["Roster"],
      summary: "Add an admin roster override",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
      body: {
        type: "object",
        additionalProperties: false,
        required: ["staff_id", "date", "location", "duty"],
        properties: {
          staff_id: { type: "string", minLength: 1 },
          date: { type: "string", format: "date" },
          location: { type: "string", enum: ["MWO", "Juhu"] },
          duty: { type: "string", minLength: 1, maxLength: 32 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_WRITE)],
  }, async (request, reply) => {
    const params = monthParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = createEntrySchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);
    if (body.data.date.slice(0, 7) !== params.data.month) {
      return reply.code(400).send({
        error: { code: "DATE_OUTSIDE_MONTH", message: "The entry date must be inside the requested month." },
      });
    }

    const staff = await prisma.staff.findUnique({ where: { id: body.data.staff_id } });
    if (!staff) return sendNotFound(reply, "STAFF_NOT_FOUND", "The staff member does not exist.");

    // Fetch all existing entries for the month and all staff for validation.
    const bounds = monthBounds(params.data.month);
    const existingRows = await prisma.rosterEntry.findMany({
      where: { date: { gte: bounds.start, lt: bounds.end }, source: { not: "cancelled" } },
      include: { staff: true },
    });
    const allStaffRows = await prisma.staff.findMany();

    const validationEntries: RosterEntry[] = [
      ...toValidationEntries(existingRows),
      {
        staff_id: body.data.staff_id,
        date: body.data.date,
        duty: body.data.duty,
        location: body.data.location,
      },
    ];
    const validationStaff: StaffMember[] = toValidationStaff(allStaffRows);
    const results = validateRoster(validationEntries, validationStaff);
    const sendResult = sendValidationResults(reply, results);
    if (sendResult.statusCode === 400) return sendResult;

    const row = await prisma.$transaction(async (tx) => {
      const created = await tx.rosterEntry.create({
        data: {
          staffId: body.data.staff_id,
          date: new Date(body.data.date + "T00:00:00.000Z"),
          location: body.data.location,
          duty: body.data.duty,
          source: "override",
        },
        include: { staff: true },
      });
      await recordAuditEvent(tx, {
        actor: request.auth!.user,
        action: "ROSTER_ENTRY_CREATED",
        targetType: "roster_entry",
        targetId: created.id,
        scopeMonth: params.data.month,
        before: null,
        after: entryAuditPayload(created),
      });
      return created;
    });
    return reply.code(201).send({ entry: entryResponse(row) });
  });

  app.patch("/api/rosters/:month/entries/:entryId", {
    schema: {
      tags: ["Roster"],
      summary: "Update an admin roster override",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month", "entryId"],
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
          entryId: { type: "string", minLength: 1 },
        },
      },
      body: {
        type: "object",
        additionalProperties: false,
        required: ["duty"],
        properties: {
          duty: { type: "string", minLength: 1, maxLength: 32 },
          location: { type: "string", enum: ["MWO", "Juhu"] },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_WRITE)],
  }, async (request, reply) => {
    const params = z.object({ month: monthSchema, entryId: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = updateEntrySchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const bounds = monthBounds(params.data.month);
    const existing = await prisma.rosterEntry.findFirst({
      where: { id: params.data.entryId, date: { gte: bounds.start, lt: bounds.end } },
    });
    if (!existing) return sendNotFound(reply, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
    if (existing.source === "cancelled") {
      return sendError(reply, 409, "ROSTER_ENTRY_CANCELLED", "Cancelled duties cannot be edited.");
    }

    // Fetch all existing entries for the month and all staff for validation.
    const existingRows = await prisma.rosterEntry.findMany({
      where: { date: { gte: bounds.start, lt: bounds.end }, source: { not: "cancelled" } },
      include: { staff: true },
    });
    const allStaffRows = await prisma.staff.findMany();

    const validationEntries: RosterEntry[] = toValidationEntries(existingRows).map(
      (entry) =>
        entry.staff_id === existing.staffId &&
        entry.date === dateKey(existing.date) &&
        entry.location === existing.location
          ? { ...entry, duty: body.data.duty, location: body.data.location ?? entry.location }
          : entry,
    );
    const validationStaff: StaffMember[] = toValidationStaff(allStaffRows);
    const results = validateRoster(validationEntries, validationStaff);
    const sendResult = sendValidationResults(reply, results);
    if (sendResult.statusCode === 400) return sendResult;

    try {
      const row = await prisma.$transaction(async (tx) => {
        const updated = await tx.rosterEntry.update({
          where: { id: params.data.entryId },
          data: { ...body.data, source: "override" },
          include: { staff: true },
        });
        await recordAuditEvent(tx, {
          actor: request.auth!.user,
          action: "ROSTER_ENTRY_UPDATED",
          targetType: "roster_entry",
          targetId: updated.id,
          scopeMonth: params.data.month,
          before: entryAuditPayload(existing),
          after: entryAuditPayload(updated),
        });
        return updated;
      });
      return { entry: entryResponse(row) };
    } catch (error) {
      if (isRecordNotFound(error)) return sendNotFound(reply, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
      throw error;
    }
  });

  app.delete("/api/rosters/:month/entries/:entryId", {
    schema: {
      tags: ["Roster"],
      summary: "Remove a roster entry",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month", "entryId"],
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
          entryId: { type: "string", minLength: 1 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_WRITE)],
  }, async (request, reply) => {
    const params = z.object({ month: monthSchema, entryId: z.string().min(1) }).safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const bounds = monthBounds(params.data.month);
    const existing = await prisma.rosterEntry.findFirst({
      where: { id: params.data.entryId, date: { gte: bounds.start, lt: bounds.end } },
    });
    if (!existing) return sendNotFound(reply, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
    if (existing.source === "cancelled") {
      return sendError(reply, 409, "ROSTER_ENTRY_CANCELLED", "Cancelled duties cannot be edited.");
    }

    // Fetch all remaining entries after deletion and all staff for validation.
    const existingRows = await prisma.rosterEntry.findMany({
      where: { date: { gte: bounds.start, lt: bounds.end }, source: { not: "cancelled" } },
      include: { staff: true },
    });
    const allStaffRows = await prisma.staff.findMany();

    const validationEntries: RosterEntry[] = toValidationEntries(existingRows).filter(
      (entry) =>
        !(entry.staff_id === existing.staffId && entry.date === dateKey(existing.date) && entry.location === existing.location),
    );
    const validationStaff: StaffMember[] = toValidationStaff(allStaffRows);
    const results = validateRoster(validationEntries, validationStaff);
    const sendResult = sendValidationResults(reply, results);
    if (sendResult.statusCode === 400) return sendResult;

    try {
      await prisma.$transaction(async (tx) => {
        await tx.rosterEntry.delete({ where: { id: params.data.entryId } });
        await recordAuditEvent(tx, {
          actor: request.auth!.user,
          action: "ROSTER_ENTRY_DELETED",
          targetType: "roster_entry",
          targetId: params.data.entryId,
          scopeMonth: params.data.month,
          before: entryAuditPayload(existing),
          after: null,
        });
      });
      return reply.code(204).send();
    } catch (error) {
      if (isRecordNotFound(error)) return sendNotFound(reply, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
      throw error;
    }
  });
}
