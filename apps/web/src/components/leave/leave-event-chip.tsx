"use client";

import {
  leaveStatusIcon,
  leaveStatusLabel,
  leaveStatusTone,
  leaveTypeLabel,
} from "@/lib/leave/status";
import type { LeaveRequest, LeaveStatus, LeaveType } from "@/lib/leave/types";
import styles from "./leave-calendar.module.css";

type LeaveEventChipProps = {
  leave: LeaveRequest;
  types: LeaveType[];
  compact?: boolean;
  onSelect: (leave: LeaveRequest) => void;
};

function toneClass(status: LeaveStatus): string {
  return styles[`tone-${leaveStatusTone(status)}`] ?? "";
}

export function LeaveEventChip({
  leave,
  types,
  compact = false,
  onSelect,
}: LeaveEventChipProps) {
  const typeLabel = leaveTypeLabel(leave.type, types);
  const statusLabel = leaveStatusLabel(leave.status);

  return (
    <button
      type="button"
      className={`${styles.chip} ${toneClass(leave.status)} ${
        compact ? styles.chipCompact : ""
      }`}
      aria-label={`${leave.staff_name}, ${typeLabel}, ${statusLabel}, ${leave.date}`}
      onClick={() => onSelect(leave)}
    >
      <span className={styles.chipIcon} aria-hidden="true">
        {leaveStatusIcon(leave.status)}
      </span>
      <span className={styles.chipText}>
        {leave.staff_name} · {typeLabel}
      </span>
      {compact ? null : (
        <span className={styles.chipStatus}>{statusLabel}</span>
      )}
    </button>
  );
}
