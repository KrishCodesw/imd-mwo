/**
 * Attendance API types for the MWO Fastify API.
 *
 * Status codes come from the configurable attendance status catalog. The
 * frontend never assumes a fixed set of codes: labels are rendered from the
 * API response. `NOT_RECORDED` is the absence of a record and is never a
 * stored status.
 */

export type AttendanceStatus = {
  code: string;
  label: string;
  active: boolean;
  sort_order: number;
  is_sample: boolean;
};

/** One recorded attendance entry from GET /api/attendance?month=YYYY-MM. */
export type AttendanceRecord = {
  id: string;
  staff_id: string;
  date: string;
  status: string;
  status_label: string;
  remark: string | null;
  recorded_by: string;
  recorded_at: string;
  updated_at: string;
};

/** Request body for PUT /api/attendance. */
export type UpsertAttendanceBody = {
  staff_id: string;
  date: string;
  status: string;
  remark?: string;
};

export type SaveAttendanceHandler = (
  input: UpsertAttendanceBody,
) => Promise<AttendanceRecord>;

export type ClearAttendanceHandler = (
  staffId: string,
  date: string,
) => Promise<void>;
