"use client";

import { useMemo } from "react";
import type { CalendarDay } from "@/lib/roster/calendar";
import type {
  MonthlyRosterView,
  RosterEntryView,
} from "@/lib/roster/adapter";
import { getEntriesByStaffAndDate } from "@/lib/roster/adapter";
import { EditableCell } from "@/components/roster/editable-cell";
import type { DraftAction } from "@/lib/roster/draft";
import type { RosterLocation } from "@/lib/api/types";
import {
  getApprovedLeaveFor,
  type LeaveOverlay,
} from "@/lib/roster/leave-overlay";
import {
  getAttendanceFor,
  type AttendanceOverlay,
} from "@/lib/roster/attendance-overlay";
import type {
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";

type MonthlyRosterGridProps = {
  monthLabel: string;
  staff: MonthlyRosterView["staff"];
  days: CalendarDay[];
  view: MonthlyRosterView;
  editMode: boolean;
  draftActions: DraftAction[];
  leaveOverlay?: LeaveOverlay;
  attendanceOverlay?: AttendanceOverlay;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  onSaveAttendance: SaveAttendanceHandler;
  onClearAttendance: ClearAttendanceHandler;
  onOpenAttendancePanel?: (date: string, dateLabel: string) => void;
  onStageCreate: (
    staffId: string,
    date: string,
    location: RosterLocation,
    duty: string,
  ) => void;
  onStageUpdate: (
    entryId: string,
    duty: string,
    location?: RosterLocation,
  ) => void;
  onStageDelete: (entryId: string) => void;
  onStageRemoveDraft: (identity: string) => void;
};

function cellEntries(
  view: MonthlyRosterView,
  staffId: string,
  date: string,
): RosterEntryView[] {
  return getEntriesByStaffAndDate(view, staffId, date);
}

export function MonthlyRosterGrid({
  monthLabel,
  staff,
  days,
  view,
  editMode,
  draftActions,
  leaveOverlay,
  attendanceOverlay,
  attendanceStatuses = [],
  canWriteAttendance = false,
  onSaveAttendance,
  onClearAttendance,
  onOpenAttendancePanel,
  onStageCreate,
  onStageUpdate,
  onStageDelete,
  onStageRemoveDraft,
}: MonthlyRosterGridProps) {
  // Dates that have at least one attendance record — used for indicator dots
  // on the column headers so admins can see at a glance which dates are marked.
  const datesWithAttendance = useMemo(() => {
    const dates = new Set<string>();
    if (!attendanceOverlay) return dates;
    for (const byDate of attendanceOverlay.values()) {
      for (const date of byDate.keys()) dates.add(date);
    }
    return dates;
  }, [attendanceOverlay]);

  if (staff.length === 0) {
    return (
      <p className="empty-state">
        No staff members have roster entries in {monthLabel}.
      </p>
    );
  }

  const canOpenPanel = canWriteAttendance && Boolean(onOpenAttendancePanel);

  return (
    <div className="roster-grid-wrap">
      <div
        className="roster-scroll"
        role="region"
        aria-label={`Monthly duty roster, ${monthLabel}`}
        tabIndex={0}
      >
        <table className="roster-table">
          <caption className="sr-only">
            Monthly duty roster, {monthLabel}
          </caption>
          <thead>
            <tr>
              <th className="official-column" scope="col">
                Staff
              </th>
              {days.map((day) => {
                const hasAttendance = datesWithAttendance.has(day.date);
                return (
                  <th
                    className={day.isWeekend ? "date-column is-weekend" : "date-column"}
                    key={day.date}
                    scope="col"
                    title={`${day.weekday}, ${day.day} ${monthLabel}`}
                  >
                    <button
                      type="button"
                      className="date-header-button"
                      aria-label={
                        `${day.weekday}, ${day.day} ${monthLabel}${
                          canOpenPanel
                            ? " — click to record attendance for this date"
                            : ""
                        }`
                      }
                      disabled={!canOpenPanel}
                      onClick={() =>
                        canOpenPanel &&
                        onOpenAttendancePanel!(
                          day.date,
                          `${day.day} ${monthLabel}`,
                        )
                      }
                    >
                      <span className="date-number">{day.day}</span>
                      <span className="date-weekday">{day.weekday}</span>
                      {hasAttendance ? (
                        <span className="attendance-dot attendance-dot--recorded" aria-hidden="true" />
                      ) : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {staff.map((member) => (
              <tr key={member.staffId}>
                <th className="official-column" scope="row">
                  <span className="official-name">{member.name}</span>
                  <span className="official-designation">
                    {member.designation}
                  </span>
                </th>
                {days.map((day) => {
                  const entries = cellEntries(view, member.staffId, day.date);
                  return (
                    <EditableCell
                      key={`${member.staffId}-${day.date}`}
                      staffId={member.staffId}
                      staffName={member.name}
                      date={day.date}
                      entries={entries}
                      draftActions={draftActions}
                      editMode={editMode}
                      approvedLeave={getApprovedLeaveFor(
                        leaveOverlay,
                        member.staffId,
                        day.date,
                      )}
                      attendanceRecord={getAttendanceFor(
                        attendanceOverlay,
                        member.staffId,
                        day.date,
                      )}
                      attendanceStatuses={attendanceStatuses}
                      canWriteAttendance={canWriteAttendance}
                      onSaveAttendance={onSaveAttendance}
                      onClearAttendance={onClearAttendance}
                      onStageCreate={onStageCreate}
                      onStageUpdate={onStageUpdate}
                      onStageDelete={onStageDelete}
                      onStageRemoveDraft={onStageRemoveDraft}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
