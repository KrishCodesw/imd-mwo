/**
 * Cover, swap and cancellation ledger types (Issue #10).
 *
 * These mirror `docs/contracts/duty-change.schema.json`. The API returns
 * lowercase `kind` and `status` values even though PostgreSQL stores uppercase
 * enums. No repayment or compensation fields exist while E1-E5 are unresolved.
 */

export const DUTY_CHANGE_KINDS = ["cover", "swap", "cancellation"] as const;
export type DutyChangeKind = (typeof DUTY_CHANGE_KINDS)[number];

export const DUTY_CHANGE_STATUSES = [
  "proposed",
  "approved",
  "rejected",
  "cancelled",
] as const;
export type DutyChangeStatus = (typeof DUTY_CHANGE_STATUSES)[number];

export type DutyChangeLocation = "MWO" | "Juhu";

export type DutyChangeLeg = {
  id: string;
  position: number;
  vacated_staff_id: string;
  vacated_staff_name: string;
  vacated_date: string;
  vacated_location: DutyChangeLocation;
  vacated_duty: string;
  vacated_entry_id: string | null;
  covering_staff_id: string | null;
  covering_staff_name: string | null;
  covering_duty: string | null;
  cover_entry_id: string | null;
};

export type DutyChangeDecision = {
  id: string;
  from_status: DutyChangeStatus | null;
  to_status: DutyChangeStatus;
  decided_by: string;
  decided_at: string;
  reason: string | null;
};

export type DutyChange = {
  id: string;
  kind: DutyChangeKind;
  status: DutyChangeStatus;
  reason: string;
  requested_by: string;
  requested_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  leave_request_id: string | null;
  created_at: string;
  updated_at: string;
  legs: DutyChangeLeg[];
  decisions: DutyChangeDecision[];
};

export type DetectedSwapLeg = {
  staff_id: string;
  staff_name: string;
  date: string;
  duty: string;
  covered_staff_id: string;
  covered_staff_name: string;
};

export type DetectedSwap = {
  change_ids: [string, string];
  legs: DetectedSwapLeg[];
  summary: string;
};

export type DutyChangeListResponse = {
  changes: DutyChange[];
  detected_swaps?: DetectedSwap[];
};

export type ProposeDutyChangeLeg = {
  vacated_entry_id?: string;
  vacated_staff_id?: string;
  vacated_date?: string;
  vacated_location?: DutyChangeLocation;
  vacated_duty?: string;
  covering_staff_id?: string;
  covering_duty?: string;
};

export type ProposeDutyChangeBody = {
  kind: DutyChangeKind;
  reason: string;
  leave_request_id?: string;
  legs: ProposeDutyChangeLeg[];
};

export type LedgerStaff = {
  id: string;
  name: string;
  designation: string;
  groupName: string;
  active: boolean;
};

export type LedgerRosterEntry = {
  id: string;
  staff_id: string;
  name: string;
  designation: string;
  group: string;
  duty: string;
  source: string;
};
