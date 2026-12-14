import type { LeaveStatus } from "./types";

export type LeaveStatusTone = "draft" | "pending" | "approved" | "rejected" | "cancelled";

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  draft: "Draft",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const STATUS_TONES: Record<LeaveStatus, LeaveStatusTone> = {
  draft: "draft",
  pending: "pending",
  approved: "approved",
  rejected: "rejected",
  cancelled: "cancelled",
};

export const LEAVE_STATUS_FILTER_OPTIONS: Array<{
  value: "all" | LeaveStatus;
  label: string;
}> = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "cancelled", label: "Cancelled" },
];

export function leaveStatusLabel(status: LeaveStatus): string {
  return LEAVE_STATUS_LABELS[status] ?? status;
}

export function leaveStatusTone(status: LeaveStatus): LeaveStatusTone {
  return STATUS_TONES[status] ?? "draft";
}

export function leaveStatusIcon(status: LeaveStatus): string {
  switch (status) {
    case "approved":
      return "✓";
    case "rejected":
      return "✕";
    case "pending":
      return "◷";
    case "cancelled":
      return "⊘";
    default:
      return "•";
  }
}

/** Leaves that still need an admin decision are the only approvable ones. */
export function isPendingLeave(status: LeaveStatus): boolean {
  return status === "pending";
}

export function leaveTypeLabel(
  code: string,
  types: Array<{ code: string; label: string }>,
): string {
  return types.find((type) => type.code === code)?.label ?? code;
}
