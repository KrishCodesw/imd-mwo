import type { FastifyInstance, FastifyReply } from "fastify";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { sendError } from "./http/errors.js";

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

function entryResponse(row: RosterRow) {
  return {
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
      where: { date: { gte: bounds.start, lt: bounds.end } },
      include: { staff: true },
      orderBy: [{ date: "asc" }, { location: "asc" }, { staffId: "asc" }],
    });
    return toRosterView(params.data.month, rows);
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
      },
      include: { staff: true },
      orderBy: [{ date: "asc" }, { location: "asc" }],
    });
    return toRosterView(query.data.month, rows);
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

    const row = await prisma.rosterEntry.create({
      data: {
        staffId: body.data.staff_id,
        date: new Date(body.data.date + "T00:00:00.000Z"),
        location: body.data.location,
        duty: body.data.duty,
        source: "override",
      },
      include: { staff: true },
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

    try {
      const row = await prisma.rosterEntry.update({
        where: { id: params.data.entryId },
        data: { ...body.data, source: "override" },
        include: { staff: true },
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

    try {
      await prisma.rosterEntry.delete({ where: { id: params.data.entryId } });
      return reply.code(204).send();
    } catch (error) {
      if (isRecordNotFound(error)) return sendNotFound(reply, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
      throw error;
    }
  });
}
