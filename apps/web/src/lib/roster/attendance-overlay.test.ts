import { describe, expect, it } from "vitest";
import type { AttendanceRecord } from "@/lib/attendance/types";
import {
  buildAttendanceOverlay,
  getAttendanceFor,
  withAttendanceRecord,
  withoutAttendanceRecord,
} from "@/lib/roster/attendance-overlay";

function record(overrides: Partial<AttendanceRecord> = {}): AttendanceRecord {
  return {
    id: "attendance-1",
    staff_id: "aarti-thakur",
    date: "2026-10-30",
    status: "present",
    status_label: "Present",
    remark: null,
    recorded_by: "user-admin",
    recorded_at: "2026-10-30T08:00:00.000Z",
    updated_at: "2026-10-30T08:00:00.000Z",
    ...overrides,
  };
}

describe("attendance overlay", () => {
  it("indexes records by staff and date", () => {
    const overlay = buildAttendanceOverlay([
      record(),
      record({ id: "attendance-2", staff_id: "amit-kumar", date: "2026-10-30" }),
    ]);

    expect(getAttendanceFor(overlay, "aarti-thakur", "2026-10-30")?.status).toBe("present");
    expect(getAttendanceFor(overlay, "amit-kumar", "2026-10-30")?.status).toBe("present");
  });

  it("returns null for a missing record instead of inventing Present", () => {
    const overlay = buildAttendanceOverlay([record()]);
    expect(getAttendanceFor(overlay, "aarti-thakur", "2026-10-31")).toBeNull();
    expect(getAttendanceFor(overlay, "nobody", "2026-10-30")).toBeNull();
    expect(getAttendanceFor(undefined, "aarti-thakur", "2026-10-30")).toBeNull();
  });

  it("adds and updates a record without mutating the previous overlay", () => {
    const initial = buildAttendanceOverlay([]);
    const added = withAttendanceRecord(initial, record());
    const updated = withAttendanceRecord(
      added,
      record({ status: "absent", status_label: "Absent" }),
    );

    expect(getAttendanceFor(initial, "aarti-thakur", "2026-10-30")).toBeNull();
    expect(getAttendanceFor(added, "aarti-thakur", "2026-10-30")?.status).toBe("present");
    expect(getAttendanceFor(updated, "aarti-thakur", "2026-10-30")?.status).toBe("absent");
  });

  it("removes a cleared record back to NOT_RECORDED", () => {
    const overlay = buildAttendanceOverlay([
      record(),
      record({ id: "attendance-2", date: "2026-10-31" }),
    ]);
    const cleared = withoutAttendanceRecord(overlay, "aarti-thakur", "2026-10-30");

    expect(getAttendanceFor(cleared, "aarti-thakur", "2026-10-30")).toBeNull();
    expect(getAttendanceFor(cleared, "aarti-thakur", "2026-10-31")?.id).toBe("attendance-2");
    expect(getAttendanceFor(overlay, "aarti-thakur", "2026-10-30")).not.toBeNull();
  });
});
