/**
 * Duty arrangement sheets, roster submission and the audit history (Issue #9).
 *
 * The sheet is assembled from live roster entries and APPROVED leave only. Both
 * are read directly, so the output never depends on a derived view and never
 * includes a pending leave request (LEAVE-005, LEAVE-006).
 *
 * Generation does not change the roster. It stores the document, writes one
 * append-only audit row, and returns the document. Printing is HTML that the
 * browser can print or save as PDF, so the API needs no PDF dependency
 * (SHEET-014).
 */

import type { FastifyInstance, FastifyReply } from "fastify";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { listAuditEvents, monthBounds, recordAuditEvent } from "./audit.js";
import { sendError, sendValidationError } from "./http/errors.js";
import {
  buildSheetRows,
  renderSheetHtml,
  validateRoster,
  type RosterEntry,
  type SheetDocument,
  type SheetLeaveBlock,
  type SheetCoverLink,
  type SheetLocation,
  type SheetRow,
  type SheetRosterEntry,
  type SheetStaff,
  type SheetWarning,
  type StaffMember,
  type ValidationResult,
} from "@imd-mwo/solver";

/**
 * The rules register that the generated data model follows. There is no rules
 * configuration table yet, so the document records the register it was built
 * against (SHEET-011).
 */
const RULES_VERSION = "docs/rules.md working baseline 1.0";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM");
const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "date must be a valid ISO date");

const monthParamsSchema = z.object({ month: monthSchema });
const sheetParamsSchema = z.object({ id: z.string().min(1) });
const submissionSchema = z.object({ note: z.string().trim().max(500).optional() }).strict();
const generateSchema = z.object({
  month: monthSchema,
  sheet_date: isoDateSchema.optional(),
  location: z.enum(["MWO", "Juhu"]).optional(),
  dates: z.array(isoDateSchema).min(1).max(31).optional(),
}).strict();
const auditQuerySchema = z.object({
  month: monthSchema.optional(),
  target_type: z.enum(["roster_entry", "roster_month", "generated_sheet", "leave_request", "attendance_record", "duty_change"]).optional(),
  target_id: z.string().min(1).optional(),
  include_leave: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

/** Default issue date for a sheet that the caller did not date. */
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function sendNotFound(reply: FastifyReply, code: string, message: string) {
  return sendError(reply, 404, code, message);
}

function sendValidationResults(reply: FastifyReply, results: ValidationResult[]) {
  const failures = results.filter((result) => result.severity === "FAIL");
  if (failures.length === 0) return reply;
  return reply.code(400).send({
    error: {
      code: "VALIDATION_ERROR",
      message: "Roster change violates one or more validation rules.",
      details: failures.map((result) => ({
        rule_id: result.rule_id,
        rule: result.rule,
        severity: result.severity,
        staff_id: result.staff_id,
        date: result.date,
        duty: result.duty,
        location: result.location,
        message: result.message,
      })),
    },
  });
}

type RosterRow = Prisma.RosterEntryGetPayload<{ include: { staff: true } }>;
type GeneratedSheetRow = Prisma.GeneratedSheetGetPayload<Record<string, never>>;

function toValidationEntries(rows: RosterRow[]): RosterEntry[] {
  return rows.map((row) => ({
    staff_id: row.staffId,
    date: dateKey(row.date),
    duty: row.duty,
    location: row.location,
  }));
}

function toValidationStaff(rows: Array<{ id: string; name: string; designation: string; groupName: string }>): StaffMember[] {
  return rows.map((row) => ({ id: row.id, name: row.name, designation: row.designation, group: row.groupName }));
}

function toSheetStaff(rows: Array<{ id: string; name: string; designation: string; groupName: string }>): SheetStaff[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    designation: row.designation,
    group: row.groupName,
  }));
}

function toSheetRoster(rows: RosterRow[]): SheetRosterEntry[] {
  return rows.map((row) => ({
    staff_id: row.staffId,
    date: dateKey(row.date),
    location: row.location as SheetLocation,
    duty: row.duty,
    source: row.source as SheetRosterEntry["source"],
  }));
}

function toSheetLeave(rows: Array<{ staffId: string; date: Date; type: string; vacatedDuty: string | null }>): SheetLeaveBlock[] {
  return rows.map((row) => ({
    staff_id: row.staffId,
    date: dateKey(row.date),
    leave_type: row.type,
    vacated_duty: row.vacatedDuty,
  }));
}

function toSheetDocument(row: GeneratedSheetRow): SheetDocument {
  return {
    sheet_id: row.id,
    sheet_date: dateKey(row.sheetDate),
    month: row.month,
    location: row.location as SheetLocation | null,
    generated_at: row.generatedAt.toISOString(),
    generated_by: row.generatedBy,
    rows: row.rows as unknown as SheetRow[],
    warnings: row.warnings as unknown as SheetWarning[],
    source: {
      rules_version: RULES_VERSION,
      roster_version: null,
      roster_month: row.month,
    },
  };
}

export function registerSheetRoutes(app: FastifyInstance, prisma: PrismaClient, guards: AuthGuards) {
  // POST /api/rosters/:month/submissions — a successful admin submission is the
  // approval event (CORE-003). It does not rewrite the roster: the entries are
  // already live, so the endpoint records the approval and returns a receipt.
  app.post("/api/rosters/:month/submissions", {
    schema: {
      tags: ["Roster"],
      summary: "Submit a roster month as approved",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["month"],
        properties: { month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } },
      },
      body: {
        type: "object",
        additionalProperties: false,
        properties: { note: { type: "string", maxLength: 500 } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.ROSTER_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = monthParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = submissionSchema.safeParse(request.body ?? {});
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const bounds = monthBounds(params.data.month);
    const rows = await prisma.rosterEntry.findMany({
      where: { date: { gte: bounds.start, lt: bounds.end }, source: { not: "cancelled" } },
      include: { staff: true },
    });
    const staffRows = await prisma.staff.findMany();

    const results = validateRoster(toValidationEntries(rows), toValidationStaff(staffRows));
    const sendResult = sendValidationResults(reply, results);
    if (sendResult.statusCode === 400) return sendResult;

    const submittedAt = new Date();
    const event = await recordAuditEvent(prisma, {
      actor: auth.user,
      action: "ROSTER_SUBMITTED",
      targetType: "roster_month",
      targetId: params.data.month,
      scopeMonth: params.data.month,
      after: {
        entry_count: rows.length,
        submitted_at: submittedAt.toISOString(),
        note: body.data.note ?? null,
      },
      reason: body.data.note ?? null,
    });

    return {
      submission: {
        month: params.data.month,
        submitted_at: submittedAt.toISOString(),
        submitted_by: auth.user.email,
        entry_count: rows.length,
        audit_event_id: event.id,
      },
    };
  });

  // POST /api/sheets/generate — build, store and return one sheet.
  app.post("/api/sheets/generate", {
    schema: {
      tags: ["Sheets"],
      summary: "Generate a duty arrangement sheet",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["month"],
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
          sheet_date: { type: "string", format: "date" },
          location: { type: "string", enum: ["MWO", "Juhu"] },
          dates: { type: "array", items: { type: "string", format: "date" }, minItems: 1, maxItems: 31 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.SHEET_GENERATE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const body = generateSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const month = body.data.month;
    const sheetDate = body.data.sheet_date ?? todayKey();
    const bounds = monthBounds(month);

    const dateFilter = body.data.dates === undefined
      ? { gte: bounds.start, lt: bounds.end }
      : {
          in: body.data.dates.map((date) => new Date(date + "T00:00:00.000Z")),
        };

    const rosterWhere: Prisma.RosterEntryWhereInput = {
      date: dateFilter,
      source: { not: "cancelled" },
    };
    if (body.data.location) rosterWhere.location = body.data.location;

    const [rosterRows, leaveRows, staffRows, approvedChanges] = await Promise.all([
      prisma.rosterEntry.findMany({
        where: rosterWhere,
        include: { staff: true },
        orderBy: [{ date: "asc" }, { location: "asc" }, { staffId: "asc" }],
      }),
      prisma.leaveRequest.findMany({
        where: { status: "APPROVED", date: dateFilter },
        select: { staffId: true, date: true, type: true, vacatedDuty: true },
        orderBy: [{ date: "asc" }, { staffId: "asc" }],
      }),
      prisma.staff.findMany(),
      prisma.dutyChange.findMany({
        where: {
          status: "APPROVED",
          legs: { some: { vacatedDate: dateFilter } },
        },
        include: {
          legs: {
            include: { vacatedStaff: true, coveringStaff: true },
            orderBy: { position: "asc" },
          },
        },
        orderBy: { requestedAt: "asc" },
      }),
    ]);

    const allowedDates = body.data.dates ? new Set(body.data.dates) : null;
    const inRange = (date: string) => {
      if (allowedDates) return allowedDates.has(date);
      return date >= dateKey(bounds.start) && date < dateKey(bounds.end);
    };
    const locationMatches = (location: string) =>
      !body.data.location || body.data.location === location;

    const coverLinks: SheetCoverLink[] = [];
    const cancelledRows: SheetRow[] = [];
    for (const change of approvedChanges) {
      for (const leg of change.legs) {
        const legDate = dateKey(leg.vacatedDate);
        if (!inRange(legDate) || !locationMatches(leg.vacatedLocation)) continue;
        if (leg.coveringStaffId && leg.coveringStaff && leg.coveringDuty) {
          coverLinks.push({
            staff_id: leg.coveringStaffId,
            date: legDate,
            vacated_staff_id: leg.vacatedStaffId,
            vacated_duty: leg.vacatedDuty,
            vacated_date: legDate,
            reason: change.reason,
          });
        }
        const designation = leg.vacatedStaff.designation;
        if (
          designation === "Meteorologist-A"
          || designation === "Meteorologist-B"
          || designation === "Scientific Assistant"
          || designation === "MTS"
        ) {
          cancelledRows.push({
            sheet_date: sheetDate,
            location: leg.vacatedLocation as SheetLocation,
            date: legDate,
            name: leg.vacatedStaff.name,
            designation,
            duty: leg.vacatedDuty,
            leave_type: null,
            remark: "Cancelled",
            kind: "cancelled",
          });
        }
      }
    }

    const built = buildSheetRows({
      sheet_date: sheetDate,
      staff: toSheetStaff(staffRows),
      roster: toSheetRoster(rosterRows),
      leave: toSheetLeave(leaveRows),
      dates: body.data.dates,
      location: body.data.location,
      coverLinks,
      cancelledRows,
    });

    const generatedBy = auth.user.email;
    const created = await prisma.$transaction(async (tx) => {
      const sheet = await tx.generatedSheet.create({
        data: {
          month,
          sheetDate: new Date(sheetDate + "T00:00:00.000Z"),
          location: body.data.location ?? null,
          generatedBy,
          rows: built.rows as unknown as Prisma.InputJsonValue,
          warnings: built.warnings as unknown as Prisma.InputJsonValue,
        },
      });
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "SHEET_GENERATED",
        targetType: "generated_sheet",
        targetId: sheet.id,
        scopeMonth: month,
        after: {
          sheet_date: sheetDate,
          location: body.data.location ?? null,
          row_count: built.rows.length,
          warning_codes: built.warnings.map((warningItem) => warningItem.code),
        },
      });
      return sheet;
    });

    return reply.code(201).send({ sheet: toSheetDocument(created) });
  });

  app.get("/api/sheets/:id", {
    schema: {
      tags: ["Sheets"],
      summary: "Read a generated sheet",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string", minLength: 1 } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.SHEET_READ)],
  }, async (request, reply) => {
    const params = sheetParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const sheet = await prisma.generatedSheet.findUnique({ where: { id: params.data.id } });
    if (!sheet) return sendNotFound(reply, "SHEET_NOT_FOUND", "The generated sheet does not exist.");
    return { sheet: toSheetDocument(sheet) };
  });

  app.get("/api/sheets/:id/print", {
    schema: {
      tags: ["Sheets"],
      summary: "Render a generated sheet as printable HTML",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["id"],
        properties: { id: { type: "string", minLength: 1 } },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.SHEET_READ)],
  }, async (request, reply) => {
    const params = sheetParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const sheet = await prisma.generatedSheet.findUnique({ where: { id: params.data.id } });
    if (!sheet) return sendNotFound(reply, "SHEET_NOT_FOUND", "The generated sheet does not exist.");

    return reply
      .header("content-type", "text/html; charset=utf-8")
      .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'")
      .send(renderSheetHtml(toSheetDocument(sheet)));
  });

  app.get("/api/audit/events", {
    schema: {
      tags: ["Audit"],
      summary: "Read the append-only audit history",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
          target_type: { type: "string", enum: ["roster_entry", "roster_month", "generated_sheet", "leave_request", "attendance_record", "duty_change"] },
          target_id: { type: "string", minLength: 1 },
          include_leave: { type: "string", enum: ["true", "false"] },
          limit: { type: "integer", minimum: 1, maximum: 500 },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.AUDIT_READ)],
  }, async (request, reply) => {
    const query = auditQuerySchema.safeParse(request.query ?? {});
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const events = await listAuditEvents(prisma, {
      month: query.data.month,
      targetType: query.data.target_type,
      targetId: query.data.target_id,
      includeLeave: query.data.include_leave !== "false",
      limit: query.data.limit ?? 100,
    });

    return { events };
  });
}
