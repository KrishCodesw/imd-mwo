"use client";

import { useState } from "react";
import type { RosterEntryView } from "@/lib/roster/adapter";
import { DUTY_OPTIONS } from "@/lib/roster/duty-options";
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
import { AttendanceHoverChips } from "@/components/roster/attendance/attendance-hover-chips";

type DailyDutyBoardProps = {
  date: string;
  dateLabel: string;
  locations: Array<{
    location: string;
    entries: RosterEntryView[];
  }>;
  editMode: boolean;
  draftActions: DraftAction[];
  leaveOverlay?: LeaveOverlay;
  attendanceOverlay?: AttendanceOverlay;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  onSaveAttendance: SaveAttendanceHandler;
  onClearAttendance: ClearAttendanceHandler;
  onStageUpdate: (
    entryId: string,
    duty: string,
    location?: RosterLocation,
  ) => void;
  onStageDelete: (entryId: string) => void;
};

type DutyChipProps = {
  code: string;
  active: boolean;
  onClick: () => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
};

function DutyChip({ code, active, onClick, onMouseEnter, onMouseLeave }: DutyChipProps) {
  return (
    <button
      type="button"
      className={`duty-board-chip ${active ? "duty-board-chip--active" : ""}`}
      aria-label={`Set duty to ${code}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={onClick}
    >
      {code}
    </button>
  );
}

export function DailyDutyBoard({
  date,
  dateLabel,
  locations,
  editMode,
  draftActions,
  leaveOverlay,
  attendanceOverlay,
  attendanceStatuses = [],
  canWriteAttendance = false,
  onSaveAttendance,
  onClearAttendance,
  onStageUpdate,
  onStageDelete,
}: DailyDutyBoardProps) {
  const [chipHover, setChipHover] = useState<string | null>(null);

  return (
    <div
      className="duty-board"
      role="region"
      aria-label={`Duty display on ${dateLabel}`}
    >
      <div className="duty-board-grid">
        {locations.length === 0 ? (
          <p className="duty-empty">No duty entries for {dateLabel}.</p>
        ) : (
          locations.map((locationGroup) => {
            const headingId = `duty-column-${locationGroup.location}`;
            return (
              <section
                className={`duty-column duty-column--${locationGroup.location.toLowerCase()}`}
                key={locationGroup.location}
                aria-labelledby={headingId}
              >
                <header className="duty-column-header">
                  <span className="duty-column-code" id={headingId}>
                    {locationGroup.location}
                  </span>
                  <span className="duty-column-label">Duty</span>
                </header>

                <ol className="duty-list">
                  {locationGroup.entries.map((entry) => {
                    const staged = draftActions.find(
                      (a): a is Extract<DraftAction, { type: "update" }> =>
                        a.type === "update" && a.entryId === entry.entryId,
                    );
                    const pendingDelete = draftActions.some(
                      (a) => a.type === "delete" && a.entryId === entry.entryId,
                    );
                    const showChips =
                      editMode &&
                      (chipHover === entry.entryId || pendingDelete || !!staged);
                    const approvedLeave = getApprovedLeaveFor(
                      leaveOverlay,
                      entry.staffId,
                      date,
                    );
                    const attendanceRecord = getAttendanceFor(
                      attendanceOverlay,
                      entry.staffId,
                      date,
                    );

                    return (
                      <li
                        className={`duty-official ${
                          pendingDelete ? "duty-official--pending-delete" : ""
                        }`}
                        key={entry.entryId}
                        onMouseEnter={() => setChipHover(entry.entryId)}
                        onMouseLeave={() => setChipHover(null)}
                      >
                        <span className="duty-official-name">
                          {entry.name}
                        </span>
                        <span className="duty-official-designation">
                          {entry.designation}
                        </span>

                        {showChips ? (
                          <div className="duty-board-cell-chips">
                            {DUTY_OPTIONS.map(({ code: duty }) => (
                              <DutyChip
                                key={duty}
                                code={duty}
                                active={
                                  staged?.duty === duty ||
                                  entry.duty === duty
                                }
                                onClick={() => {
                                  onStageUpdate(entry.entryId, duty, entry.location);
                                  setChipHover(null);
                                }}
                                onMouseEnter={() => setChipHover(entry.entryId)}
                                onMouseLeave={() => setChipHover(null)}
                              />
                            ))}
                            <button
                              type="button"
                              className="duty-board-chip duty-board-chip--delete"
                              aria-label="Delete this entry"
                              onMouseEnter={() => setChipHover(entry.entryId)}
                              onMouseLeave={() => setChipHover(null)}
                              onClick={() => {
                                onStageDelete(entry.entryId);
                                setChipHover(null);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <span className="duty-official-duty">
                            {staged?.duty ?? entry.duty}
                            {staged ? " (staged)" : ""}
                          </span>
                        )}
                        <AttendanceHoverChips
                          staffId={entry.staffId}
                          staffName={entry.name}
                          date={date}
                          record={attendanceRecord}
                          statuses={attendanceStatuses}
                          canWrite={canWriteAttendance}
                          onSave={onSaveAttendance}
                          onClear={onClearAttendance}
                        />

                        <span className="duty-official-source">
                          [{entry.source}]
                        </span>

                        {approvedLeave ? (
                          <span
                            className="duty-official-leave"
                            title={`Approved leave: ${approvedLeave.type}`}
                          >
                            <span aria-hidden="true">✓</span> Leave ·{" "}
                            {approvedLeave.type}
                          </span>
                        ) : null}

                        {!showChips && editMode && !pendingDelete && (
                          <span
                            className="duty-board-add-hint"
                            title="Hover to edit"
                          >
                            ·
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>

                {locationGroup.entries.length === 0 ? (
                  <p className="duty-empty">No officials assigned.</p>
                ) : null}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
