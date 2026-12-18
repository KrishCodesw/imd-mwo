import type { AttendanceRecord } from "@/lib/attendance/types";

type AttendanceBadgeProps = {
  record: AttendanceRecord;
};

/**
 * Compact attendance badge rendered under a duty code. The label comes from
 * the configurable status catalog; the component invents no status.
 */
export function AttendanceBadge({ record }: AttendanceBadgeProps) {
  return (
    <span
      className="attendance-badge"
      data-attendance-status={record.status}
      title={`Attendance: ${record.status_label}`}
    >
      {record.status_label}
    </span>
  );
}
