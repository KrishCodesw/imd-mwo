/**
 * Cover, swap and cancellation ledger (Issue #10).
 *
 * A proposal is recorded with its full decision history and never changes the
 * live roster. Only an explicit admin approval changes roster entries, inside
 * one transaction. Approved changes are visible to roster validation and sheet
 * generation because they update `roster_entries` and stay linked in the
 * ledger. No repayment, compensation or notification logic is included while
 * E1-E5 are unresolved.
 */

import type { FastifyInstance } from "fastify";
import {
  Prisma,
  type PrismaClient,
  type DutyChangeKind as PrismaDutyChangeKind,
  type DutyChangeStatus as PrismaDutyChangeStatus,
  type RosterEntrySource,
} from "@prisma/client";
import { z } from "zod";
import type { AuthGuards } from "./auth/guards.js";
import { PERMISSIONS } from "./auth/rbac.js";
import { recordAuditEvent, type AuditClient } from "./audit.js";
import { AppError, sendValidationError } from "./http/errors.js";
import {
  canTransitionDutyChange,
  detectReciprocalSwaps,
  validateDutyChangeLegs,
  type ApprovedCoverLeg,
  type DutyChangeKindValue,
  type DutyChangeStatusValue,
  type SwapDetectionRules,
} from "./duty-changes-rules.js";
import { validateRoster, type RosterEntry, type StaffMember } from "@imd-mwo/solver";

const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must use YYYY-MM");
const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "date must be a valid ISO date");

const kindSchema = z.enum(["cover", "swap", "cancellation"]);
const statusSchema = z.enum(["proposed", "approved", "rejected", "cancelled"]);

const legInputSchema = z.object({
  vacated_entry_id: z.string().trim().min(1).optional(),
  vacated_staff_id: z.string().trim().min(1).optional(),
  vacated_date: isoDateSchema.optional(),
  vacated_location: z.enum(["MWO", "Juhu"]).optional(),
  vacated_duty: z.string().trim().min(1).max(32).optional(),
  covering_staff_id: z.string().trim().min(1).optional(),
  covering_duty: z.string().trim().min(1).max(32).optional(),
}).strict();

const proposeSchema = z.object({
  kind: kindSchema,
  reason: z.string().trim().min(1).max(1000),
  leave_request_id: z.string().trim().min(1).optional(),
  legs: z.array(legInputSchema).min(1).max(2),
}).strict();

const decisionSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
}).strict();

const listQuerySchema = z.object({
  month: monthSchema.optional(),
  kind: kindSchema.optional(),
  status: statusSchema.optional(),
  staff_id: z.string().trim().min(1).optional(),
  detect_swaps: z.enum(["true", "false"]).optional(),
});

const idParamsSchema = z.object({ id: z.string().min(1) });

const KIND_TO_DB: Record<z.infer<typeof kindSchema>, PrismaDutyChangeKind> = {
  cover: "COVER",
  swap: "SWAP",
  cancellation: "CANCELLATION",
};

const STATUS_TO_DB: Record<z.infer<typeof statusSchema>, PrismaDutyChangeStatus> = {
  proposed: "PROPOSED",
  approved: "APPROVED",
  rejected: "REJECTED",
  cancelled: "CANCELLED",
};

type DutyChangeRow = Prisma.DutyChangeGetPayload<{
  include: {
    legs: { include: { vacatedStaff: true; coveringStaff: true } };
    decisions: true;
  };
}>;

function dateKey(date: Date): string {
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

const includeChange = {
  legs: {
    include: { vacatedStaff: true, coveringStaff: true },
    orderBy: { position: "asc" as const },
  },
  decisions: { orderBy: { decidedAt: "asc" as const } },
};

function toDutyChangeResponse(row: DutyChangeRow) {
  return {
    id: row.id,
    kind: row.kind.toLowerCase(),
    status: row.status.toLowerCase(),
    reason: row.reason,
    requested_by: row.requestedBy,
    requested_at: row.requestedAt.toISOString(),
    decided_by: row.decidedBy ?? null,
    decided_at: row.decidedAt?.toISOString() ?? null,
    decision_reason: row.decisionReason ?? null,
    leave_request_id: row.leaveRequestId ?? null,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
    legs: row.legs.map((leg) => ({
      id: leg.id,
      position: leg.position,
      vacated_staff_id: leg.vacatedStaffId,
      vacated_staff_name: leg.vacatedStaff.name,
      vacated_date: dateKey(leg.vacatedDate),
      vacated_location: leg.vacatedLocation,
      vacated_duty: leg.vacatedDuty,
      vacated_entry_id: leg.vacatedEntryId ?? null,
      covering_staff_id: leg.coveringStaffId ?? null,
      covering_staff_name: leg.coveringStaff?.name ?? null,
      covering_duty: leg.coveringDuty ?? null,
      cover_entry_id: leg.coverEntryId ?? null,
    })),
    decisions: row.decisions.map((decision) => ({
      id: decision.id,
      from_status: decision.fromStatus?.toLowerCase() ?? null,
      to_status: decision.toStatus.toLowerCase(),
      decided_by: decision.decidedBy,
      decided_at: decision.decidedAt.toISOString(),
      reason: decision.reason ?? null,
    })),
  };
}

function changeAuditPayload(row: DutyChangeRow) {
  return {
    kind: row.kind.toLowerCase(),
    status: row.status.toLowerCase(),
    reason: row.reason,
    leave_request_id: row.leaveRequestId ?? null,
    legs: row.legs.map((leg) => ({
      vacated_staff_id: leg.vacatedStaffId,
      vacated_date: dateKey(leg.vacatedDate),
      vacated_location: leg.vacatedLocation,
      vacated_duty: leg.vacatedDuty,
      vacated_entry_id: leg.vacatedEntryId ?? null,
      covering_staff_id: leg.coveringStaffId ?? null,
      covering_duty: leg.coveringDuty ?? null,
      cover_entry_id: leg.coverEntryId ?? null,
    })),
  };
}

function changeScopeMonth(legs: Array<{ vacatedDate: Date }>): string | null {
  const first = legs[0];
  return first ? dateKey(first.vacatedDate).slice(0, 7) : null;
}

function toValidationStaff(
  rows: Array<{ id: string; name: string; designation: string; groupName: string }>,
): StaffMember[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    designation: row.designation,
    group: row.groupName,
  }));
}

type ResolvedLeg = {
  position: number;
  vacatedEntryId: string;
  vacatedStaffId: string;
  vacatedDate: Date;
  vacatedLocation: string;
  vacatedDuty: string;
  originalSource: RosterEntrySource;
  coveringStaffId: string | null;
  coveringDuty: string | null;
};

async function resolveProposalLegs(
  prisma: PrismaClient,
  kind: DutyChangeKindValue,
  legsInput: Array<z.infer<typeof legInputSchema>>,
): Promise<ResolvedLeg[]> {
  const resolved: ResolvedLeg[] = [];

  for (let index = 0; index < legsInput.length; index += 1) {
    const input = legsInput[index]!;
    let entry: {
      id: string;
      staffId: string;
      date: Date;
      location: string;
      duty: string;
      source: RosterEntrySource;
    } | null = null;

    if (input.vacated_entry_id) {
      entry = await prisma.rosterEntry.findUnique({
        where: { id: input.vacated_entry_id },
        select: { id: true, staffId: true, date: true, location: true, duty: true, source: true },
      });
      if (!entry) {
        throw new AppError(404, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
      }
      const mismatch = (input.vacated_staff_id && input.vacated_staff_id !== entry.staffId)
        || (input.vacated_date && input.vacated_date !== dateKey(entry.date))
        || (input.vacated_location && input.vacated_location !== entry.location)
        || (input.vacated_duty && input.vacated_duty !== entry.duty);
      if (mismatch) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "The leg does not match the referenced roster entry.",
        );
      }
    } else {
      if (!input.vacated_staff_id || !input.vacated_date || !input.vacated_location) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Each leg needs vacated_entry_id or vacated_staff_id, vacated_date and vacated_location.",
        );
      }
      entry = await prisma.rosterEntry.findFirst({
        where: {
          staffId: input.vacated_staff_id,
          date: new Date(input.vacated_date + "T00:00:00.000Z"),
          location: input.vacated_location,
          ...(input.vacated_duty ? { duty: input.vacated_duty } : {}),
        },
        orderBy: { id: "asc" },
        select: { id: true, staffId: true, date: true, location: true, duty: true, source: true },
      });
      if (!entry) {
        throw new AppError(404, "ROSTER_ENTRY_NOT_FOUND", "The roster entry does not exist.");
      }
    }

    if (entry.source === "cancelled") {
      throw new AppError(
        409,
        "ROSTER_ENTRY_CANCELLED",
        "The referenced duty has already been cancelled.",
      );
    }

    let coveringStaffId: string | null = null;
    let coveringDuty: string | null = null;
    if (kind !== "cancellation") {
      if (!input.covering_staff_id) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Cover and swap legs must name a covering staff member.",
        );
      }
      const coveringStaff = await prisma.staff.findUnique({ where: { id: input.covering_staff_id } });
      if (!coveringStaff) {
        throw new AppError(404, "STAFF_NOT_FOUND", "The covering staff member does not exist.");
      }
      if (!coveringStaff.active) {
        throw new AppError(400, "STAFF_INACTIVE", "The covering staff member is not active.");
      }
      coveringStaffId = coveringStaff.id;
      coveringDuty = input.covering_duty ?? entry.duty;
    }

    resolved.push({
      position: index + 1,
      vacatedEntryId: entry.id,
      vacatedStaffId: entry.staffId,
      vacatedDate: entry.date,
      vacatedLocation: entry.location,
      vacatedDuty: entry.duty,
      originalSource: entry.source,
      coveringStaffId,
      coveringDuty,
    });
  }

  const shapeError = validateDutyChangeLegs(
    kind,
    resolved.map((leg) => ({
      vacatedStaffId: leg.vacatedStaffId,
      coveringStaffId: leg.coveringStaffId,
    })),
  );
  if (shapeError) throw new AppError(400, "INVALID_CHANGE", shapeError);

  return resolved;
}

async function findOpenConflict(
  client: AuditClient,
  leg: ResolvedLeg,
  options: { excludeEntryIds?: string[]; excludeChangeId?: string } = {},
): Promise<void> {
  const openLeg = await client.dutyChangeLeg.findFirst({
    where: {
      vacatedEntryId: leg.vacatedEntryId,
      ...(options.excludeChangeId ? { dutyChangeId: { not: options.excludeChangeId } } : {}),
      dutyChange: { status: { in: ["PROPOSED", "APPROVED"] } },
    },
    include: { dutyChange: true },
  });
  if (openLeg) {
    throw new AppError(
      409,
      "DUTY_CHANGE_CONFLICT",
      `The duty already has an open ${openLeg.dutyChange.status.toLowerCase()} change.`,
    );
  }

  if (!leg.coveringStaffId) return;

  const openCover = await client.dutyChangeLeg.findFirst({
    where: {
      coveringStaffId: leg.coveringStaffId,
      vacatedDate: leg.vacatedDate,
      vacatedLocation: leg.vacatedLocation,
      ...(options.excludeChangeId ? { dutyChangeId: { not: options.excludeChangeId } } : {}),
      dutyChange: { status: { in: ["PROPOSED", "APPROVED"] } },
    },
  });
  if (openCover) {
    throw new AppError(
      409,
      "DUTY_CHANGE_CONFLICT",
      "The covering staff member already has an open change for that date and location.",
    );
  }

  const existingDuty = await client.rosterEntry.findFirst({
    where: {
      staffId: leg.coveringStaffId,
      date: leg.vacatedDate,
      location: leg.vacatedLocation,
      source: { not: "cancelled" },
      ...(options.excludeEntryIds && options.excludeEntryIds.length > 0
        ? { id: { notIn: options.excludeEntryIds } }
        : {}),
    },
  });
  if (existingDuty) {
    throw new AppError(
      409,
      "COVERING_STAFF_ALREADY_ASSIGNED",
      "The covering staff member already has a duty on that date and location.",
    );
  }

  const onLeave = await client.leaveRequest.findFirst({
    where: {
      staffId: leg.coveringStaffId,
      status: "APPROVED",
      date: { lte: leg.vacatedDate },
      OR: [{ endDate: null }, { endDate: { gte: leg.vacatedDate } }],
    },
  });
  if (onLeave) {
    throw new AppError(
      409,
      "COVERING_STAFF_ON_LEAVE",
      "The covering staff member has approved leave on that date.",
    );
  }
}

async function validatePlannedRoster(
  client: AuditClient,
  legs: ResolvedLeg[],
): Promise<void> {
  const months = [...new Set(legs.map((leg) => dateKey(leg.vacatedDate).slice(0, 7)))];
  const dateFilters = months.flatMap((month) => {
    const bounds = monthBounds(month);
    return [{ date: { gte: bounds.start, lt: bounds.end } }];
  });
  const replacedEntryIds = new Set(
    legs.map((leg) => leg.vacatedEntryId).filter((id): id is string => Boolean(id)),
  );

  const [existingRows, staffRows] = await Promise.all([
    client.rosterEntry.findMany({
      where: { OR: dateFilters, source: { not: "cancelled" } },
    }),
    client.staff.findMany(),
  ]);

  const entries: RosterEntry[] = existingRows
    .filter((row) => !replacedEntryIds.has(row.id))
    .map((row) => ({
      staff_id: row.staffId,
      date: dateKey(row.date),
      duty: row.duty,
      location: row.location,
    }));

  for (const leg of legs) {
    if (!leg.coveringStaffId || !leg.coveringDuty) continue;
    entries.push({
      staff_id: leg.coveringStaffId,
      date: dateKey(leg.vacatedDate),
      duty: leg.coveringDuty,
      location: leg.vacatedLocation,
    });
  }

  const results = validateRoster(entries, toValidationStaff(staffRows));
  const failures = results.filter((result) => result.severity === "FAIL");
  if (failures.length > 0) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Roster change violates one or more validation rules.",
      failures.map((result) => ({
        path: result.rule_id,
        message: result.message,
      })),
    );
  }
}

async function listDetectedSwaps(
  prisma: PrismaClient,
  month: string | undefined,
  rules: SwapDetectionRules,
) {
  if (!rules.enabled) return [];
  const bounds = month ? monthBounds(month) : null;
  const changes = await prisma.dutyChange.findMany({
    where: {
      status: "APPROVED",
      kind: "COVER",
      ...(bounds
        ? { legs: { some: { vacatedDate: { gte: bounds.start, lt: bounds.end } } } }
        : {}),
    },
    include: includeChange,
    orderBy: { requestedAt: "desc" },
  });

  const legs: ApprovedCoverLeg[] = [];
  for (const change of changes) {
    for (const leg of change.legs) {
      if (!leg.coveringStaffId) continue;
      legs.push({
        changeId: change.id,
        legId: leg.id,
        vacatedStaffId: leg.vacatedStaffId,
        vacatedStaffName: leg.vacatedStaff.name,
        coveringStaffId: leg.coveringStaffId,
        coveringStaffName: leg.coveringStaff?.name ?? leg.coveringStaffId,
        vacatedDate: dateKey(leg.vacatedDate),
        vacatedDuty: leg.vacatedDuty,
        coveringDuty: leg.coveringDuty ?? leg.vacatedDuty,
        reason: change.reason,
      });
    }
  }
  return detectReciprocalSwaps(legs, rules);
}

export function registerDutyChangeRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  guards: AuthGuards,
  swapRules: SwapDetectionRules,
) {
  app.get("/api/duty-changes", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "List cover, swap and cancellation ledger records",
      security: [{ bearerAuth: [] }],
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: {
          month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" },
          kind: { type: "string", enum: ["cover", "swap", "cancellation"] },
          status: { type: "string", enum: ["proposed", "approved", "rejected", "cancelled"] },
          staff_id: { type: "string", minLength: 1 },
          detect_swaps: { type: "string", enum: ["true", "false"] },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_READ)],
  }, async (request, reply) => {
    const query = listQuerySchema.safeParse(request.query ?? {});
    if (!query.success) return sendValidationError(reply, query.error.issues);

    const andFilters: Prisma.DutyChangeWhereInput[] = [];
    if (query.data.month) {
      const bounds = monthBounds(query.data.month);
      andFilters.push({ legs: { some: { vacatedDate: { gte: bounds.start, lt: bounds.end } } } });
    }
    if (query.data.kind) andFilters.push({ kind: KIND_TO_DB[query.data.kind] });
    if (query.data.status) andFilters.push({ status: STATUS_TO_DB[query.data.status] });
    if (query.data.staff_id) {
      andFilters.push({
        legs: {
          some: {
            OR: [
              { vacatedStaffId: query.data.staff_id },
              { coveringStaffId: query.data.staff_id },
            ],
          },
        },
      });
    }

    const changes = await prisma.dutyChange.findMany({
      where: andFilters.length > 0 ? { AND: andFilters } : {},
      include: includeChange,
      orderBy: { requestedAt: "desc" },
    });

    const response: { changes: ReturnType<typeof toDutyChangeResponse>[]; detected_swaps?: unknown } = {
      changes: changes.map((row) => toDutyChangeResponse(row as DutyChangeRow)),
    };
    if (query.data.detect_swaps === "true") {
      response.detected_swaps = await listDetectedSwaps(prisma, query.data.month, swapRules);
    }
    return response;
  });

  app.get("/api/duty-changes/:id", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "Read one cover, swap or cancellation ledger record",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_READ)],
  }, async (request, reply) => {
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const change = await prisma.dutyChange.findUnique({
      where: { id: params.data.id },
      include: includeChange,
    });
    if (!change) throw new AppError(404, "DUTY_CHANGE_NOT_FOUND", "The duty change does not exist.");
    return { change: toDutyChangeResponse(change as DutyChangeRow) };
  });

  app.post("/api/duty-changes", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "Propose a cover, swap or cancellation change",
      security: [{ bearerAuth: [] }],
      body: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "reason", "legs"],
        properties: {
          kind: { type: "string", enum: ["cover", "swap", "cancellation"] },
          reason: { type: "string", minLength: 1, maxLength: 1000 },
          leave_request_id: { type: "string", minLength: 1 },
          legs: {
            type: "array",
            minItems: 1,
            maxItems: 2,
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                vacated_entry_id: { type: "string", minLength: 1 },
                vacated_staff_id: { type: "string", minLength: 1 },
                vacated_date: { type: "string", format: "date" },
                vacated_location: { type: "string", enum: ["MWO", "Juhu"] },
                vacated_duty: { type: "string", minLength: 1, maxLength: 32 },
                covering_staff_id: { type: "string", minLength: 1 },
                covering_duty: { type: "string", minLength: 1, maxLength: 32 },
              },
            },
          },
        },
      },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_WRITE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const body = proposeSchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const kind = body.data.kind as DutyChangeKindValue;
    if (body.data.leave_request_id) {
      const leave = await prisma.leaveRequest.findUnique({ where: { id: body.data.leave_request_id } });
      if (!leave) throw new AppError(404, "LEAVE_NOT_FOUND", "The leave request does not exist.");
    }

    const legs = await resolveProposalLegs(prisma, kind, body.data.legs);
    const excludedEntryIds = legs.map((leg) => leg.vacatedEntryId);
    for (const leg of legs) {
      await findOpenConflict(prisma, leg, { excludeEntryIds: excludedEntryIds });
    }

    const created = await prisma.$transaction(async (tx) => {
      const change = await tx.dutyChange.create({
        data: {
          kind: KIND_TO_DB[body.data.kind],
          status: "PROPOSED",
          reason: body.data.reason,
          requestedBy: auth.user.id,
          leaveRequestId: body.data.leave_request_id ?? null,
          legs: {
            create: legs.map((leg) => ({
              position: leg.position,
              vacatedStaffId: leg.vacatedStaffId,
              vacatedDate: leg.vacatedDate,
              vacatedLocation: leg.vacatedLocation,
              vacatedDuty: leg.vacatedDuty,
              vacatedEntryId: leg.vacatedEntryId,
              originalSource: leg.originalSource,
              coveringStaffId: leg.coveringStaffId,
              coveringDuty: leg.coveringDuty,
            })),
          },
          decisions: {
            create: {
              fromStatus: null,
              toStatus: "PROPOSED",
              decidedBy: auth.user.id,
              reason: body.data.reason,
            },
          },
        },
        include: includeChange,
      });
      const row = change as DutyChangeRow;
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "DUTY_CHANGE_PROPOSED",
        targetType: "duty_change",
        targetId: row.id,
        scopeMonth: changeScopeMonth(row.legs),
        before: null,
        after: changeAuditPayload(row),
        reason: row.reason,
      });
      return row;
    });

    return reply.code(201).send({ change: toDutyChangeResponse(created) });
  });

  app.post("/api/duty-changes/:id/approve", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "Approve a proposed cover, swap or cancellation change",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_APPROVE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = decisionSchema.safeParse(request.body ?? {});
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const updated = await prisma.$transaction(async (tx) => {
      const change = await tx.dutyChange.findUnique({
        where: { id: params.data.id },
        include: includeChange,
      });
      if (!change) throw new AppError(404, "DUTY_CHANGE_NOT_FOUND", "The duty change does not exist.");
      if (change.status !== "PROPOSED") {
        throw new AppError(400, "INVALID_TRANSITION", "Only proposed changes can be approved.");
      }

      const legs: ResolvedLeg[] = [];
      for (const leg of change.legs) {
        const original = leg.vacatedEntryId
          ? await tx.rosterEntry.findUnique({ where: { id: leg.vacatedEntryId } })
          : await tx.rosterEntry.findFirst({
              where: {
                staffId: leg.vacatedStaffId,
                date: leg.vacatedDate,
                location: leg.vacatedLocation,
                duty: leg.vacatedDuty,
              },
              orderBy: { id: "asc" },
            });
        if (!original) {
          throw new AppError(
            409,
            "DUTY_CHANGE_CONFLICT",
            "The original duty no longer exists.",
          );
        }
        if (original.source === "cancelled") {
          throw new AppError(
            409,
            "DUTY_CHANGE_CONFLICT",
            "The original duty has already been cancelled.",
          );
        }
        if (
          original.staffId !== leg.vacatedStaffId
          || dateKey(original.date) !== dateKey(leg.vacatedDate)
          || original.location !== leg.vacatedLocation
          || original.duty !== leg.vacatedDuty
        ) {
          throw new AppError(
            409,
            "DUTY_CHANGE_CONFLICT",
            "The original duty changed after the proposal was created.",
          );
        }

        legs.push({
          position: leg.position,
          vacatedEntryId: original.id,
          vacatedStaffId: leg.vacatedStaffId,
          vacatedDate: leg.vacatedDate,
          vacatedLocation: leg.vacatedLocation,
          vacatedDuty: leg.vacatedDuty,
          originalSource: leg.originalSource,
          coveringStaffId: leg.coveringStaffId,
          coveringDuty: leg.coveringDuty,
        });
      }

      const replacedEntryIds = legs.map((leg) => leg.vacatedEntryId);
      for (const leg of legs) {
        if (leg.coveringStaffId) {
          const staff = await tx.staff.findUnique({ where: { id: leg.coveringStaffId } });
          if (!staff || !staff.active) {
            throw new AppError(400, "STAFF_INACTIVE", "The covering staff member is not active.");
          }
        }
        await findOpenConflict(tx, leg, {
          excludeEntryIds: replacedEntryIds,
          excludeChangeId: change.id,
        });
      }

      await validatePlannedRoster(tx, legs);

      for (const leg of change.legs) {
        const dbLeg = leg;
        await tx.rosterEntry.update({
          where: { id: legs[dbLeg.position - 1]!.vacatedEntryId },
          data: { source: "cancelled" },
        });
        const planned = legs[dbLeg.position - 1]!;
        if (planned.coveringStaffId && planned.coveringDuty) {
          const cover = await tx.rosterEntry.create({
            data: {
              staffId: planned.coveringStaffId,
              date: planned.vacatedDate,
              location: planned.vacatedLocation,
              duty: planned.coveringDuty,
              source: "cover",
            },
          });
          await tx.dutyChangeLeg.update({
            where: { id: dbLeg.id },
            data: { coverEntryId: cover.id },
          });
        }
      }

      const decidedAt = new Date();
      await tx.dutyChange.update({
        where: { id: change.id },
        data: {
          status: "APPROVED",
          decidedBy: auth.user.id,
          decidedAt,
          decisionReason: body.data.reason ?? null,
        },
      });
      await tx.dutyChangeDecision.create({
        data: {
          dutyChangeId: change.id,
          fromStatus: "PROPOSED",
          toStatus: "APPROVED",
          decidedBy: auth.user.id,
          decidedAt,
          reason: body.data.reason ?? null,
        },
      });

      const refreshed = await tx.dutyChange.findUniqueOrThrow({
        where: { id: change.id },
        include: includeChange,
      });
      const row = refreshed as DutyChangeRow;
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "DUTY_CHANGE_APPROVED",
        targetType: "duty_change",
        targetId: row.id,
        scopeMonth: changeScopeMonth(row.legs),
        before: changeAuditPayload(change as DutyChangeRow),
        after: changeAuditPayload(row),
        reason: body.data.reason ?? row.reason,
      });
      return row;
    });

    return { change: toDutyChangeResponse(updated) };
  });

  app.post("/api/duty-changes/:id/reject", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "Reject a proposed cover, swap or cancellation change",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_APPROVE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = decisionSchema.safeParse(request.body ?? {});
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const updated = await prisma.$transaction(async (tx) => {
      const change = await tx.dutyChange.findUnique({
        where: { id: params.data.id },
        include: includeChange,
      });
      if (!change) throw new AppError(404, "DUTY_CHANGE_NOT_FOUND", "The duty change does not exist.");
      if (!canTransitionDutyChange(change.status as DutyChangeStatusValue, "REJECTED")) {
        throw new AppError(400, "INVALID_TRANSITION", "Only proposed changes can be rejected.");
      }

      const decidedAt = new Date();
      await tx.dutyChange.update({
        where: { id: change.id },
        data: {
          status: "REJECTED",
          decidedBy: auth.user.id,
          decidedAt,
          decisionReason: body.data.reason ?? null,
        },
      });
      await tx.dutyChangeDecision.create({
        data: {
          dutyChangeId: change.id,
          fromStatus: "PROPOSED",
          toStatus: "REJECTED",
          decidedBy: auth.user.id,
          decidedAt,
          reason: body.data.reason ?? null,
        },
      });

      const refreshed = await tx.dutyChange.findUniqueOrThrow({
        where: { id: change.id },
        include: includeChange,
      });
      const row = refreshed as DutyChangeRow;
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "DUTY_CHANGE_REJECTED",
        targetType: "duty_change",
        targetId: row.id,
        scopeMonth: changeScopeMonth(row.legs),
        before: changeAuditPayload(change as DutyChangeRow),
        after: changeAuditPayload(row),
        reason: body.data.reason ?? null,
      });
      return row;
    });

    return { change: toDutyChangeResponse(updated) };
  });

  app.post("/api/duty-changes/:id/cancel", {
    schema: {
      tags: ["Cover and swaps"],
      summary: "Cancel a proposed or approved cover, swap or cancellation change",
      security: [{ bearerAuth: [] }],
      params: { type: "object", required: ["id"], properties: { id: { type: "string", minLength: 1 } } },
    },
    preHandler: [guards.authenticate, guards.requirePermission(PERMISSIONS.COVER_APPROVE)],
  }, async (request, reply) => {
    const auth = request.auth!;
    const params = idParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);
    const body = decisionSchema.safeParse(request.body ?? {});
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const updated = await prisma.$transaction(async (tx) => {
      const change = await tx.dutyChange.findUnique({
        where: { id: params.data.id },
        include: includeChange,
      });
      if (!change) throw new AppError(404, "DUTY_CHANGE_NOT_FOUND", "The duty change does not exist.");
      if (!canTransitionDutyChange(change.status as DutyChangeStatusValue, "CANCELLED")) {
        throw new AppError(
          400,
          "INVALID_TRANSITION",
          "This change cannot be cancelled in its current status.",
        );
      }

      if (change.status === "APPROVED") {
        for (const leg of change.legs) {
          if (leg.vacatedEntryId) {
            await tx.rosterEntry.updateMany({
              where: { id: leg.vacatedEntryId, source: "cancelled" },
              data: { source: leg.originalSource },
            });
          }
          if (leg.coverEntryId) {
            await tx.rosterEntry.deleteMany({ where: { id: leg.coverEntryId } });
          }
        }
      }

      const decidedAt = new Date();
      await tx.dutyChange.update({
        where: { id: change.id },
        data: {
          status: "CANCELLED",
          decidedBy: auth.user.id,
          decidedAt,
          decisionReason: body.data.reason ?? null,
        },
      });
      await tx.dutyChangeDecision.create({
        data: {
          dutyChangeId: change.id,
          fromStatus: change.status,
          toStatus: "CANCELLED",
          decidedBy: auth.user.id,
          decidedAt,
          reason: body.data.reason ?? null,
        },
      });

      const refreshed = await tx.dutyChange.findUniqueOrThrow({
        where: { id: change.id },
        include: includeChange,
      });
      const row = refreshed as DutyChangeRow;
      await recordAuditEvent(tx, {
        actor: auth.user,
        action: "DUTY_CHANGE_CANCELLED",
        targetType: "duty_change",
        targetId: row.id,
        scopeMonth: changeScopeMonth(row.legs),
        before: changeAuditPayload(change as DutyChangeRow),
        after: changeAuditPayload(row),
        reason: body.data.reason ?? null,
      });
      return row;
    });

    return { change: toDutyChangeResponse(updated) };
  });
}
