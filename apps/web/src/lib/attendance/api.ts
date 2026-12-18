import { apiRequestWithAuth } from "@/lib/api/client";
import type {
  AttendanceRecord,
  AttendanceStatus,
  UpsertAttendanceBody,
} from "@/lib/attendance/types";

/** Recorded attendance for a month. Days with no record are NOT_RECORDED. */
export function fetchAttendance(
  month: string,
  signal?: AbortSignal,
): Promise<AttendanceRecord[]> {
  return apiRequestWithAuth<{ month: string; records: AttendanceRecord[] }>(
    `/api/attendance?month=${encodeURIComponent(month)}`,
    { signal },
  ).then((body) => body.records);
}

/** Configurable attendance status catalog. */
export function fetchAttendanceStatuses(
  signal?: AbortSignal,
): Promise<AttendanceStatus[]> {
  return apiRequestWithAuth<{ statuses: AttendanceStatus[] }>(
    "/api/attendance/statuses",
    { signal },
  ).then((body) => body.statuses);
}

/** Record or correct attendance for one staff member and date. */
export function saveAttendance(
  body: UpsertAttendanceBody,
  signal?: AbortSignal,
): Promise<AttendanceRecord> {
  return apiRequestWithAuth<{ record: AttendanceRecord }>("/api/attendance", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).then((response) => response.record);
}

/** Clear a record back to NOT_RECORDED. */
export function clearAttendance(
  staffId: string,
  date: string,
  signal?: AbortSignal,
): Promise<void> {
  return apiRequestWithAuth<void>(
    `/api/attendance/${encodeURIComponent(staffId)}/${encodeURIComponent(date)}`,
    { method: "DELETE", signal },
  );
}
