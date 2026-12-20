"use client";

import { useState } from "react";
import { dutyClass } from "@/lib/roster/duties";
import { DUTY_OPTIONS, isDutyCode } from "@/lib/roster/duty-options";
import type { RosterEntryView } from "@/lib/roster/adapter";
import type { DraftAction } from "@/lib/roster/draft";
import type { RosterLocation } from "@/lib/api/types";
import type { LeaveBlock } from "@/lib/leave/types";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import { AttendanceHoverChips } from "@/components/roster/attendance/attendance-hover-chips";

type EditableCellProps = {
  staffId: string;
  staffName: string;
  date: string;
  entries: RosterEntryView[];
  draftActions: DraftAction[];
  editMode: boolean;
  approvedLeave?: LeaveBlock | null;
  attendanceRecord?: AttendanceRecord | null;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  onSaveAttendance?: SaveAttendanceHandler;
  onClearAttendance?: ClearAttendanceHandler;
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

export function EditableCell({
  staffId,
  staffName,
  date,
  entries,
  draftActions,
  editMode,
  approvedLeave,
  attendanceRecord = null,
  attendanceStatuses = [],
  canWriteAttendance = false,
  onSaveAttendance,
  onClearAttendance,
  onStageCreate,
  onStageUpdate,
  onStageDelete,
  onStageRemoveDraft,
}: EditableCellProps) {
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newLocation, setNewLocation] = useState<RosterLocation>("MWO");

  // Read-only cells must ignore any draft that is still in memory, even if one
  // was left behind by an admin session in the same browser.
  const visibleDraftActions = editMode ? draftActions : [];
  const creates = visibleDraftActions.filter(
    (action): action is Extract<DraftAction, { type: "create" }> =>
      action.type === "create" &&
      action.staffId === staffId &&
      action.date === date,
  );

  return (
    <td className="duty-cell" title={staffName + ", " + date}>
      <div className="duty-cell-content duty-cell-content--stacked">
        {entries.map((entry) => {
          const update = visibleDraftActions.find(
            (action): action is Extract<DraftAction, { type: "update" }> =>
              action.type === "update" && action.entryId === entry.entryId,
          );
          const pendingDelete = visibleDraftActions.some(
            (action) =>
              action.type === "delete" && action.entryId === entry.entryId,
          );
          const displayDuty = update?.duty ?? entry.duty;
          const staged = Boolean(update || pendingDelete);
          const editOpen = activeEntryId === entry.entryId;

          return (
            <div
              className={
                "duty-cell-item" +
                (staged ? " duty-cell-item--staged" : "") +
                (pendingDelete ? " duty-cell-item--pending-delete" : "")
              }
              key={entry.entryId}
            >
              <div className="duty-cell-item-main">
                <span
                  className={
                    "duty-code " +
                    (isDutyCode(displayDuty)
                      ? dutyClass(displayDuty)
                      : "duty-code--unknown") +
                    (staged ? " duty-code--staged" : "")
                  }
                  title={staged ? "Staged: " + displayDuty : undefined}
                >
                  {displayDuty}
                </span>
                <span className="duty-cell-location">{entry.location}</span>
                {pendingDelete ? (
                  <span className="duty-cell-state">Pending delete</span>
                ) : null}
                {editOpen && !pendingDelete ? (
                  <div
                    className="duty-cell-chips duty-cell-chips--open"
                    aria-label="Choose duty code"
                  >
                    {DUTY_OPTIONS.map((option) => (
                      <button
                        type="button"
                        className={
                          "duty-chip" +
                          (displayDuty === option.code ? " duty-chip--active" : "")
                        }
                        key={option.code}
                        aria-label={"Set duty to " + option.code}
                        aria-pressed={displayDuty === option.code}
                        onClick={() =>
                          onStageUpdate(
                            entry.entryId,
                            option.code,
                            entry.location,
                          )
                        }
                      >
                        {option.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="duty-chip duty-chip--delete"
                      aria-label="Delete this entry"
                      onClick={() => {
                        onStageDelete(entry.entryId);
                        setActiveEntryId(null);
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ) : null}
              </div>
              {onSaveAttendance && onClearAttendance ? (
                <div className="attendance-hover-wrap">
                  <AttendanceHoverChips
                    staffId={staffId}
                    staffName={staffName}
                    date={date}
                    record={attendanceRecord}
                    statuses={attendanceStatuses}
                    canWrite={canWriteAttendance}
                    onSave={onSaveAttendance}
                    onClear={onClearAttendance}
                  />
                  {attendanceRecord ? (
                    <span className="attendance-dot attendance-dot--recorded" aria-hidden="true" />
                  ) : null}
                </div>
              ) : null}
              {editMode ? (
                <button
                  type="button"
                  className="duty-cell-edit-trigger"
                  aria-expanded={editOpen}
                  aria-label={
                    (editOpen ? "Close" : "Edit") +
                    " " +
                    displayDuty +
                    " for " +
                    staffName +
                    " on " +
                    date +
                    " at " +
                    entry.location
                  }
                  onClick={() =>
                    setActiveEntryId(editOpen ? null : entry.entryId)
                  }
                >
                  {editOpen ? "Done" : "Edit"}
                </button>
              ) : null}
            </div>
          );
        })}

        {creates.map((action) => (
          <div className="duty-cell-item duty-cell-item--staged" key={action.id}>
            <div className="duty-cell-item-main">
              <span
                className={
                  "duty-code " +
                  (isDutyCode(action.duty)
                    ? dutyClass(action.duty)
                    : "duty-code--unknown") +
                  " duty-code--staged"
                }
              >
                {action.duty}
              </span>
              <span className="duty-cell-location">
                {action.location} · pending
              </span>
            </div>
            <button
              type="button"
              className="duty-cell-edit-trigger"
              aria-label="Remove staged addition"
              onClick={() => onStageRemoveDraft(action.id)}
            >
              Remove
            </button>
          </div>
        ))}

        {approvedLeave ? (
          <span
            className="duty-cell-leave"
            title={`Approved leave: ${approvedLeave.type}`}
          >
            <span aria-hidden="true">✓</span> Leave · {approvedLeave.type}
          </span>
        ) : null}

        {editMode ? (
          <div className="duty-cell-add">
            <button
              type="button"
              className="duty-cell-add-trigger"
              aria-expanded={adding}
              onClick={() => setAdding((current) => !current)}
            >
              {adding ? "Cancel add" : "+ Add"}
            </button>
            {adding ? (
              <div className="duty-cell-add-panel duty-cell-add-panel--open">
                <label className="duty-cell-location-picker">
                  Location
                  <select
                    value={newLocation}
                    onChange={(event) =>
                      setNewLocation(event.target.value as RosterLocation)
                    }
                  >
                    <option value="MWO">MWO</option>
                    <option value="Juhu">Juhu</option>
                  </select>
                </label>
                <div className="duty-cell-chips" aria-label="Add duty code">
                  {DUTY_OPTIONS.map((option) => (
                    <button
                      type="button"
                      className="duty-chip"
                      key={option.code}
                      aria-label={
                        "Add " + option.code + " duty at " + newLocation
                      }
                      onClick={() => {
                        onStageCreate(
                          staffId,
                          date,
                          newLocation,
                          option.code,
                        );
                        setAdding(false);
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </td>
  );
}
