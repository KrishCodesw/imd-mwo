/**
 * Leave API types for the MWO Fastify API.
 *
 * The backend returns lowercase status values even though the database stores
 * uppercase enum values. A leave request may span multiple dates via `end_date`.
 */

export const LEAVE_STATUSES = [
  "draft",
  "pending",
  "approved",
  "rejected",
  "cancelled",
] as const;

export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

/** Leave statuses that can be cancelled through POST /api/leave/:id/cancel. */
export const CANCELLABLE_LEAVE_STATUSES: LeaveStatus[] = [
  "pending",
  "approved",
];

export type LeaveType = {
  code: string;
  label: string;
  isSample: boolean;
  active: boolean;
};

export type LeaveDecision = {
  id: string;
  from_status: LeaveStatus;
  to_status: LeaveStatus;
  decided_by: string;
  decided_at: string;
  reason: string | null;
};

/** One leave request as returned by GET /api/leave. */
export type LeaveRequest = {
  id: string;
  staff_id: string;
  staff_name: string;
  date: string;
  end_date: string | null;
  type: string;
  status: LeaveStatus;
  vacated_duty: string | null;
  vacated_entry_id: string | null;
  approved_by: string | null;
  decided_at: string | null;
  decided_by: string | null;
  decision_reason: string | null;
  applied_at: string;
  applied_by: string;
  remarks: string | null;
  source: string | null;
  decisions: LeaveDecision[];
};

/** One approved leave block from GET /api/leave/blocks?month=YYYY-MM. */
export type LeaveBlock = {
  staff_id: string;
  date: string;
  type: string;
  vacated_duty: string | null;
};

/** Request body for POST /api/leave. */
export type CreateLeaveRequestBody = {
  staff_id: string;
  date: string;
  end_date?: string;
  type: string;
  remarks?: string;
  source?: string;
};

/** One leave balance entry from GET /api/leave/balance. */
export type LeaveBalance = {
  leave_type: string;
  year: number;
  balance: number;
};

/** Response body from GET /api/leave/balance. */
export type LeaveBalanceResponse = {
  staff_id: string;
  staff_name: string;
  balances: LeaveBalance[];
};
