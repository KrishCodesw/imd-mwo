"use client";

import { formatLongDate } from "@/lib/roster/calendar";
import { leaveStatusIcon, leaveStatusLabel, leaveStatusTone, leaveTypeLabel } from "@/lib/leave/status";
import type { LeaveRequest, LeaveStatus, LeaveType } from "@/lib/leave/types";
import styles from "./leave-calendar.module.css";

type LeaveDayViewProps = {
  date: string;
  leaves: LeaveRequest[];
  types: LeaveType[];
  onSelectLeave: (leave: LeaveRequest) => void;
};

function toneClass(status: LeaveStatus): string {
  return styles[`tone-${leaveStatusTone(status)}`] ?? "";
}

export function LeaveDayView({ date, leaves, types, onSelectLeave }: LeaveDayViewProps) {
  const sorted = [...leaves].sort((a, b) =>
    a.staff_name.localeCompare(b.staff_name),
  );

  return (
    <div className={styles.dayView}>
      <div className={styles.dayViewHeading}>
        <h3 className={styles.dayViewTitle}>{formatLongDate(date)}</h3>
        <span className={styles.dayViewCount}>
          {sorted.length} {sorted.length === 1 ? "request" : "requests"}
        </span>
      </div>

      {sorted.length === 0 ? (
        <p className={styles.emptyState}>
          No leave requests recorded for this date.
        </p>
      ) : (
        <ul className={styles.agendaList}>
          {sorted.map((leave) => (
            <li key={leave.id}>
              <button
                type="button"
                className={styles.agendaRow}
                onClick={() => onSelectLeave(leave)}
                aria-label={`Open ${leave.staff_name}'s ${leaveTypeLabel(
                  leave.type,
                  types,
                )} request`}
              >
                <span className={styles.agendaName}>{leave.staff_name}</span>
                <span className={styles.agendaType}>
                  {leaveTypeLabel(leave.type, types)}
                </span>
                <span
                  className={`${styles.statusBadge} ${toneClass(leave.status)}`}
                >
                  <span aria-hidden="true">
                    {leaveStatusIcon(leave.status)}
                  </span>
                  {leaveStatusLabel(leave.status)}
                </span>
                <span className={styles.chevron} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
