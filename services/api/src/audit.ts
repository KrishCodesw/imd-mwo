/**
 * Append-only audit history (DATA-004, CORE-004).
 *
 * Two sources feed one history:
 *
 * - `audit_events`: written here for roster entry changes, roster submission and
 *   sheet generation. The database trigger rejects updates and deletes.
 * - `leave_decisions`: written by the leave model. They are read into the same
 *   list and marked `source: "leave_decision"` so leave history is not duplicated.
 */

import { Prisma, type PrismaClient, type $Enums } from "@prisma/client";
import type { AuthUser } from "./auth/types.js";

export type AuditClient = Prisma.TransactionClient | PrismaClient;

export type AuditTargetType =
  | "roster_entry"
  | "roster_month"
  | "generated_sheet"
  | "leave_request"
  | "attendance_record"
  | "duty_change";

/** Contract spelling of each stored enum value. */
export const AUDIT_ACTION_LABELS: Record<$Enums.AuditAction, string> = {
  ROSTER_ENTRY_CREATED: "roster_entry_created",
  ROSTER_ENTRY_UPDATED: "roster_entry_updated",
  ROSTER_ENTRY_DELETED: "roster_entry_deleted",
  ROSTER_SUBMITTED: "roster_submitted",
  SHEET_GENERATED: "sheet_generated",
  ATTENDANCE_RECORDED: "attendance_recorded",
  ATTENDANCE_UPDATED: "attendance_updated",
  ATTENDANCE_CLEARED: "attendance_cleared",
  DUTY_CHANGE_PROPOSED: "duty_change_proposed",
  DUTY_CHANGE_APPROVED: "duty_change_approved",
  DUTY_CHANGE_REJECTED: "duty_change_rejected",
  DUTY_CHANGE_CANCELLED: "duty_change_cancelled",
};

export type AuditEventInput = {
  actor: AuthUser;
  action: $Enums.AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  scopeMonth: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
};

export type AuditEventResponse = {
  id: string;
  occurred_at: string;
  actor: { id: string; email: string | null; role: string | null };
  action: string;
  target_type: string;
  target_id: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  source: string;
};

type AuditRow = {
  id: string;
  occurredAt: Date;
  actorId: string;
  actorEmail: string | null;
  actorRole: string;
  action: $Enums.AuditAction;
  targetType: string;
  targetId: string;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
  reason: string | null;
  source: string;
};

function optionalJson(
  value: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.JsonNull | undefined {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.JsonNull;
  return value as Prisma.InputJsonValue;
}

export function toAuditEventResponse(row: AuditRow): AuditEventResponse {
  return {
    id: row.id,
    occurred_at: row.occurredAt.toISOString(),
    actor: { id: row.actorId, email: row.actorEmail, role: row.actorRole },
    action: AUDIT_ACTION_LABELS[row.action] ?? row.action,
    target_type: row.targetType,
    target_id: row.targetId,
    before: row.before,
    after: row.after,
    reason: row.reason,
    source: row.source,
  };
}

/** Write one audit row inside the caller's transaction. */
export async function recordAuditEvent(
  client: AuditClient,
  input: AuditEventInput,
): Promise<AuditEventResponse> {
  const row = await client.auditEvent.create({
    data: {
      actorId: input.actor.id,
      actorEmail: input.actor.email,
      actorRole: input.actor.role,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      scopeMonth: input.scopeMonth,
      before: optionalJson(input.before),
      after: optionalJson(input.after),
      reason: input.reason ?? null,
    },
  });
  return toAuditEventResponse(row);
}

const LEAVE_STATUS_ACTIONS: Record<$Enums.LeaveStatus, string> = {
  DRAFT: "leave_submitted",
  SUBMITTED: "leave_submitted",
  APPROVED: "leave_approved",
  REJECTED: "leave_rejected",
  CANCELLED: "leave_cancelled",
};

type LeaveDecisionRow = {
  id: string;
  leaveRequestId: string;
  fromStatus: $Enums.LeaveStatus;
  toStatus: $Enums.LeaveStatus;
  decidedBy: string;
  decidedAt: Date;
  reason: string | null;
  leaveRequest: { staffId: string; date: Date; type: string };
};

/**
 * Present a leave decision in the audit shape. The leave model stores only the
 * deciding user id, so the email and role are null here.
 */
export function leaveDecisionToAuditEvent(row: LeaveDecisionRow): AuditEventResponse {
  return {
    id: "leave-decision-" + row.id,
    occurred_at: row.decidedAt.toISOString(),
    actor: { id: row.decidedBy, email: null, role: null },
    action: LEAVE_STATUS_ACTIONS[row.toStatus] ?? "leave_decision",
    target_type: "leave_request",
    target_id: row.leaveRequestId,
    before: { status: row.fromStatus, staff_id: row.leaveRequest.staffId, date: dateKey(row.leaveRequest.date), leave_type: row.leaveRequest.type },
    after: { status: row.toStatus, staff_id: row.leaveRequest.staffId, date: dateKey(row.leaveRequest.date), leave_type: row.leaveRequest.type },
    reason: row.reason,
    source: "leave_decision",
  };
}

export function monthBounds(month: string) {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  return {
    start: new Date(Date.UTC(year, monthIndex, 1)),
    end: new Date(Date.UTC(year, monthIndex + 1, 1)),
  };
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export type AuditListFilters = {
  month?: string;
  targetType?: string;
  targetId?: string;
  includeLeave: boolean;
  limit: number;
};

/** Read the combined history, newest first. */
export async function listAuditEvents(
  prisma: PrismaClient,
  filters: AuditListFilters,
): Promise<AuditEventResponse[]> {
  const events = await prisma.auditEvent.findMany({
    where: {
      ...(filters.month ? { scopeMonth: filters.month } : {}),
      ...(filters.targetType ? { targetType: filters.targetType } : {}),
      ...(filters.targetId ? { targetId: filters.targetId } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: filters.limit,
  });

  const history: AuditEventResponse[] = events.map((row) => toAuditEventResponse(row));

  if (filters.includeLeave && !filters.targetType) {
    const bounds = filters.month ? monthBounds(filters.month) : null;
    const decisions = await prisma.leaveDecision.findMany({
      where: bounds
        ? { leaveRequest: { date: { gte: bounds.start, lt: bounds.end } } }
        : {},
      include: { leaveRequest: { select: { staffId: true, date: true, type: true } } },
      orderBy: { decidedAt: "desc" },
      take: filters.limit,
    });
    history.push(...decisions.map((row) => leaveDecisionToAuditEvent(row)));
  }

  return history
    .sort((left, right) => right.occurred_at.localeCompare(left.occurred_at))
    .slice(0, filters.limit);
}
