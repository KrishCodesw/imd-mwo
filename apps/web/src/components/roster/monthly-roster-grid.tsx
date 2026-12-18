"use client";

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
  onStageCreate,
  onStageUpdate,
  onStageDelete,
  onStageRemoveDraft,
}: MonthlyRosterGridProps) {
  if (staff.length === 0) {
    return (
      <p className="empty-state">
        No staff members have roster entries in {monthLabel}.
      </p>
    );
  }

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
              {days.map((day) => (
                <th
                  className={day.isWeekend ? "date-column is-weekend" : "date-column"}
                  key={day.date}
                  scope="col"
                  title={`${day.weekday}, ${day.day} ${monthLabel}`}
                >
                  <span className="date-number">{day.day}</span>
                  <span className="date-weekday">{day.weekday}</span>
                </th>
              ))}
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
