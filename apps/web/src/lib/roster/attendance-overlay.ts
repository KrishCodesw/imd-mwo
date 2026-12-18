import type { AttendanceRecord } from "@/lib/attendance/types";

/**
 * Recorded attendance indexed by staff and date for the roster views. A missing
 * key means NOT_RECORDED: it is never converted to a Present record.
 */
export type AttendanceOverlay = Map<string, Map<string, AttendanceRecord>>;

export function buildAttendanceOverlay(
  records: AttendanceRecord[],
): AttendanceOverlay {
  const overlay: AttendanceOverlay = new Map();

  for (const record of records) {
    const byDate =
      overlay.get(record.staff_id) ?? new Map<string, AttendanceRecord>();
    byDate.set(record.date, record);
    overlay.set(record.staff_id, byDate);
  }

  return overlay;
}

export function getAttendanceFor(
  overlay: AttendanceOverlay | undefined,
  staffId: string,
  date: string,
): AttendanceRecord | null {
  return overlay?.get(staffId)?.get(date) ?? null;
}

export function withAttendanceRecord(
  overlay: AttendanceOverlay,
  record: AttendanceRecord,
): AttendanceOverlay {
  const next: AttendanceOverlay = new Map(overlay);
  const byDate = new Map(next.get(record.staff_id) ?? []);
  byDate.set(record.date, record);
  next.set(record.staff_id, byDate);
  return next;
}

export function withoutAttendanceRecord(
  overlay: AttendanceOverlay,
  staffId: string,
  date: string,
): AttendanceOverlay {
  const next: AttendanceOverlay = new Map(overlay);
  const byDate = next.get(staffId);
  if (!byDate) return next;
  const nextDates = new Map(byDate);
  nextDates.delete(date);
  if (nextDates.size === 0) {
    next.delete(staffId);
  } else {
    next.set(staffId, nextDates);
  }
  return next;
}
