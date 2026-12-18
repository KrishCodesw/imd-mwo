"use client";

import { useCallback, useMemo, useState } from "react";
import type {
  MonthlyRosterView,
  RosterStaff,
} from "@/lib/roster/adapter";
import {
  getEntriesByStaffAndDate,
  getStaffForDate,
} from "@/lib/roster/adapter";
import {
  clearAttendance,
  saveAttendance,
} from "@/lib/attendance/api";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import { Drawer } from "@/components/ui/drawer";

type AttendanceDatePanelProps = {
  date: string;
  dateLabel: string;
  view: MonthlyRosterView;
  attendanceOverlay: Map<string, Map<string, AttendanceRecord>>;
  attendanceStatuses: AttendanceStatus[];
  canWriteAttendance: boolean;
  onSaveAttendance: SaveAttendanceHandler;
  onClearAttendance: ClearAttendanceHandler;
  onClose: () => void;
};

/**
 * Date-centric attendance panel (Option A — primary).
 * Opens when an admin clicks a date column header in the monthly grid.
 * Lets the admin mark attendance for every staff member assigned to that
 * date in a single panel, then save all changes at once.
 */
export function AttendanceDatePanel({
  date,
  dateLabel,
  view,
  attendanceOverlay,
  attendanceStatuses,
  canWriteAttendance,
  onSaveAttendance,
  onClearAttendance,
  onClose,
}: AttendanceDatePanelProps) {
  const [pending, setPending] = useState<Map<
    string,
    { status: string; remark?: string }
  >>(new Map());
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  const activeStatuses = useMemo(
    () => attendanceStatuses.filter((s) => s.active),
    [attendanceStatuses],
  );
  const canEdit = canWriteAttendance && activeStatuses.length > 0;

  const staffForDate: RosterStaff[] = useMemo(
    () => getStaffForDate(view, date),
    [view, date],
  );

  const totalCount = staffForDate.length;
  const progress = totalCount > 0 ? (savedCount / totalCount) * 100 : 0;

  const handleSelect = useCallback(
    (staffId: string, status: string, remark?: string) => {
      setPending((current) => {
        const next = new Map(current);
        next.set(staffId, { status, remark });
        return next;
      });
    },
    [],
  );

  const handleClearPending = useCallback((staffId: string) => {
    setPending((current) => {
      const next = new Map(current);
      next.delete(staffId);
      return next;
    });
  }, []);

  const handleSaveAll = useCallback(async () => {
    if (!canEdit) return;
    setSaving(true);
    const entries = Array.from(pending.entries());
    let completed = 0;

    for (const [staffId, change] of entries) {
      try {
        await onSaveAttendance({
          staff_id: staffId,
          date,
          status: change.status,
          remark: change.remark,
        });
        completed++;
        setSavedCount(completed);
      } catch {
        // Individual failures surface via workspace error handling.
      }
    }

    setPending(new Map());
    setSaving(false);
  }, [pending, date, canEdit, onSaveAttendance]);

  const handleClearRecord = useCallback(
    async (staffId: string) => {
      try {
        await onClearAttendance(staffId, date);
        handleClearPending(staffId);
      } catch {
        // Errors surface via workspace error handling.
      }
    },
    [date, onClearAttendance, handleClearPending],
  );

  if (!staffForDate.length) {
    return (
      <Drawer title="Attendance" subtitle={dateLabel} onClose={onClose}>
        <div className="attendance-panel-empty">
          <p>No staff members have duty entries on {dateLabel}.</p>
        </div>
      </Drawer>
    );
  }

  const subtitle = `${dateLabel} · ${totalCount} staff member${
    totalCount === 1 ? "" : "s"
  }`;

  return (
    <Drawer title="Record attendance" subtitle={subtitle} onClose={onClose}>
      <div className="attendance-panel-progress">
        <span className="attendance-panel-progress-text">
          {savedCount} of {totalCount} recorded
        </span>
        <span className="attendance-panel-progress-count">
          ({Math.round(progress)}%)
        </span>
        <div className="attendance-panel-progress-bar">
          <div
            className="attendance-panel-progress-fill"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <div className="attendance-panel-body">
        {staffForDate.map((member) => {
          const entries = getEntriesByStaffAndDate(
            view,
            member.staffId,
            date,
          );
          const entry = entries[0];
          const existing =
            attendanceOverlay.get(member.staffId)?.get(date) ?? null;
          const pendingChange = pending.get(member.staffId);
          const selectedStatus =
            pendingChange?.status ?? existing?.status ?? "";
          const selectedRemark =
            pendingChange?.remark ?? existing?.remark ?? null;

          const dutyChip = entry
            ? `${entry.duty} · ${entry.location}`
            : "No duty";

          return (
            <div
              className="attendance-panel-staff"
              key={member.staffId}
            >
              <div className="attendance-panel-staff-info">
                <span className="attendance-panel-staff-name">
                  {member.name}
                </span>
                <span className="attendance-panel-staff-meta">
                  {member.designation} · {dutyChip}
                </span>
              </div>

              <div className="attendance-panel-statuses">
                {activeStatuses.map((status) => {
                  const isSelected = selectedStatus === status.code;
                  const pillClass = isSelected
                    ? `attendance-panel-status-pill--selected ${status.code}`
                    : "attendance-panel-status-pill";
                  return (
                    <button
                      type="button"
                      className={pillClass}
                      key={status.code}
                      disabled={!canEdit || saving}
                      aria-pressed={isSelected}
                      onClick={() =>
                        handleSelect(member.staffId, status.code)
                      }
                    >
                      {status.label}
                    </button>
                  );
                })}
                {selectedStatus && canEdit && !saving && !pendingChange && (
                  <button
                    type="button"
                    className="attendance-panel-status-pill attendance-panel-status-pill--selected"
                    disabled={saving}
                    onClick={() => handleClearRecord(member.staffId)}
                    aria-label={`Clear attendance for ${member.name}`}
                  >
                    ✕
                  </button>
                )}
                {existing &&
                  !pendingChange &&
                  canEdit &&
                  !saving && (
                    <button
                      type="button"
                      className="attendance-panel-status-pill"
                      disabled={saving}
                      onClick={() =>
                        handleSelect(
                          member.staffId,
                          existing.status,
                          existing.remark ?? undefined,
                        )
                      }
                      aria-label={`Edit attendance for ${member.name}`}
                    >
                      Edit
                    </button>
                  )}
              </div>

              {(pendingChange?.remark ||
                (existing?.remark && !pendingChange)) && (
                <div className="attendance-panel-remark">
                  <input
                    type="text"
                    className="attendance-panel-remark-input"
                    placeholder="Remark"
                    value={selectedRemark ?? ""}
                    onChange={(event) => {
                      setPending((current) => {
                        const next = new Map(current);
                        const prev =
                          next.get(member.staffId) ?? {
                            status: selectedStatus,
                          };
                        next.set(member.staffId, {
                          ...prev,
                          remark: event.target.value || undefined,
                        });
                        return next;
                      });
                    }}
                    disabled={!canEdit || saving}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="attendance-panel-footer">
        <button
          type="button"
          className="panel-btn-discard"
          disabled={saving}
          onClick={onClose}
        >
          {saving ? "Saving…" : "Close"}
        </button>
        <button
          type="button"
          className="panel-btn-save"
          disabled={
            !canEdit || saving || pending.size === 0
          }
          onClick={handleSaveAll}
        >
          {saving ? "Saving…" : `Save all (${pending.size})`}
        </button>
      </div>
    </Drawer>
  );
}
