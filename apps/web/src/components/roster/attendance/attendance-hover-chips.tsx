"use client";

import { useCallback, useState } from "react";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import { AttendanceBadge } from "./attendance-badge";

type AttendanceHoverChipsProps = {
  staffId: string;
  staffName: string;
  date: string;
  record: AttendanceRecord | null;
  statuses: AttendanceStatus[];
  canWrite: boolean;
  onSave: SaveAttendanceHandler;
  onClear: ClearAttendanceHandler;
};

/**
 * Hover-reveal attendance chips (Option B — secondary quick marking).
 * Hidden by default; appears on cell hover with Present / Absent / Leave pills.
 * Clicking a pill auto-saves immediately — no drawer, no modal.
 */
export function AttendanceHoverChips({
  staffId,
  staffName,
  date,
  record,
  statuses,
  canWrite,
  onSave,
  onClear,
}: AttendanceHoverChipsProps) {
  const [saving, setSaving] = useState(false);
  const activeStatuses = statuses.filter((s) => s.active);
  const canEdit = canWrite && activeStatuses.length > 0;

  const handleSelect = useCallback(
    async (status: string) => {
      if (!canEdit || saving) return;
      setSaving(true);
      try {
        await onSave({
          staff_id: staffId,
          date,
          status,
        });
      } finally {
        setSaving(false);
      }
    },
    [staffId, date, canEdit, saving, onSave],
  );

  const handleClear = useCallback(async () => {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      await onClear(staffId, date);
    } finally {
      setSaving(false);
    }
  }, [staffId, date, canEdit, saving, onClear]);

  if (!record && !canEdit) return null;

  const selectedStatus = record?.status ?? "";

  return (
    <div className="attendance-hover-chip">
      {canEdit ? (
        <>
          {activeStatuses.map((status) => {
            const isSelected = selectedStatus === status.code;
            const pillClass = isSelected
              ? `attendance-hover-chip-button--selected ${status.code}`
              : "attendance-hover-chip-button";
            return (
              <button
                type="button"
                className={pillClass}
                key={status.code}
                disabled={saving}
                aria-pressed={isSelected}
                aria-label={record
                  ? `Attendance for ${staffName} on ${date}: ${status.label}`
                  : `Record attendance for ${staffName} on ${date}: ${status.label}`}
                onClick={() => handleSelect(status.code)}
              >
                {status.label}
              </button>
            );
          })}
          {record && !saving && (
            <button
              type="button"
              className="attendance-hover-chip-button attendance-hover-chip-button--clear"
              disabled={saving}
              aria-label={`Clear attendance for ${staffName} on ${date}`}
              onClick={handleClear}
            >
              ✕
            </button>
          )}
        </>
      ) : record ? (
        <AttendanceBadge record={record} />
      ) : null}
    </div>
  );
}
