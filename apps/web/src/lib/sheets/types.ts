/**
 * Duty arrangement sheet and audit history types (Issue #9).
 *
 * These mirror `docs/contracts/sheet-document.schema.json` and
 * `docs/contracts/audit-event.schema.json`. Duty codes and leave types are
 * passed through exactly as the API returns them: the interface never assigns
 * a meaning to a code that `docs/rules.md` does not confirm.
 */

export type SheetKind = "roster" | "leave" | "cover" | "cancelled";

export type SheetLocation = "MWO" | "Juhu";

export type SheetRow = {
  sheet_date: string;
  location: SheetLocation;
  date: string;
  name: string;
  designation: string;
  duty: string;
  leave_type: string | null;
  remark: string;
  kind: SheetKind;
};

export type SheetWarning = {
  code: string;
  message: string;
};

export type SheetDocument = {
  sheet_id: string;
  sheet_date: string;
  month: string;
  location: SheetLocation | null;
  generated_at: string;
  generated_by: string;
  rows: SheetRow[];
  warnings: SheetWarning[];
  source: {
    rules_version: string;
    roster_version: string | null;
    roster_month: string;
  };
};

export type AuditAction =
  | "roster_entry_created"
  | "roster_entry_updated"
  | "roster_entry_deleted"
  | "roster_submitted"
  | "sheet_generated"
  | "leave_submitted"
  | "leave_approved"
  | "leave_rejected"
  | "leave_cancelled"
  | "duty_change_proposed"
  | "duty_change_approved"
  | "duty_change_rejected"
  | "duty_change_cancelled";

export type AuditTargetType =
  | "roster_entry"
  | "roster_month"
  | "generated_sheet"
  | "leave_request"
  | "duty_change";

export type AuditEvent = {
  id: string;
  occurred_at: string;
  actor: {
    id: string;
    email: string | null;
    role: string | null;
  };
  action: AuditAction;
  target_type: AuditTargetType;
  target_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  reason: string | null;
  source: "api" | "leave_decision";
};

export type RosterSubmission = {
  month: string;
  submitted_at: string;
  submitted_by: string;
  entry_count: number;
  audit_event_id: string;
};
