"use client";

import { useId, useState } from "react";
import { formatLongDate } from "@/lib/roster/calendar";
import { DUTY_OPTIONS } from "@/lib/roster/duty-options";
import type { MonthlyRosterView } from "@/lib/roster/adapter";
import type { MobileDayEntry } from "@/lib/roster/mobile";
import type { RosterLocation } from "@/lib/api/types";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import { AttendanceControl } from "@/components/roster/attendance/attendance-control";
import { MobileDutyBadge } from "./mobile-duty-badge";
import { MobileSheet } from "./mobile-sheet";
import styles from "./mobile-roster.module.css";

export type MobileDutySheetTarget =
  | { kind: "entry"; entry: MobileDayEntry }
  | { kind: "details"; entry: MobileDayEntry }
  | {
      kind: "add";
      date: string;
      location: RosterLocation;
      staffId?: string;
    };

type MobileDutySheetProps = {
  target: MobileDutySheetTarget;
  view: MonthlyRosterView;
  currentStaffId: string | null;
  currentStaffName: string | null;
  canWrite: boolean;
  attendanceRecord?: AttendanceRecord | null;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  onSaveAttendance?: SaveAttendanceHandler;
  onClearAttendance?: ClearAttendanceHandler;
  onClose: () => void;
  onRequestEdit: (entry: MobileDayEntry) => void;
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
  onRemoveDraft: (identity: string) => void;
};

function statusText(entry: MobileDayEntry): string {
  if (entry.isPendingCreate) return "Pending addition";
  if (entry.isPendingDelete) return "Pending removal";
  if (entry.isStaged) return "Staged change";
  return "Live roster entry";
}

export function MobileDutySheet({
  target,
  view,
  currentStaffId,
  currentStaffName,
  canWrite,
  attendanceRecord = null,
  attendanceStatuses = [],
  canWriteAttendance = false,
  onSaveAttendance,
  onClearAttendance,
  onClose,
  onRequestEdit,
  onStageCreate,
  onStageUpdate,
  onStageDelete,
  onRemoveDraft,
}: MobileDutySheetProps) {
  const staffFieldId = useId();
  const locationFieldId = useId();

  const staffOptions = [...view.staff];
  if (
    currentStaffId &&
    !staffOptions.some((member) => member.staffId === currentStaffId)
  ) {
    staffOptions.unshift({
      staffId: currentStaffId,
      name: currentStaffName ?? "You",
      designation: "",
    });
  }

  const initialStaffId =
    target.kind === "add"
      ? (target.staffId ??
          (currentStaffId &&
          staffOptions.some((member) => member.staffId === currentStaffId)
            ? currentStaffId
            : staffOptions[0]?.staffId ?? ""))
      : "";

  const [staffId, setStaffId] = useState(initialStaffId);
  const [location, setLocation] = useState<RosterLocation>(
    target.kind === "add" ? target.location : "MWO",
  );

  if (target.kind === "add") {
    const canAdd = Boolean(staffId);

    return (
      <MobileSheet
        title="Add duty"
        subtitle={formatLongDate(target.date)}
        onClose={onClose}
        footer={
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onClose}
          >
            Cancel
          </button>
        }
      >
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor={staffFieldId}>
            Staff
          </label>
          <select
            id={staffFieldId}
            className={styles.staffSelect}
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            disabled={staffOptions.length === 0}
          >
            {staffOptions.length === 0 ? (
              <option value="">No staff members available</option>
            ) : (
              staffOptions.map((member) => (
                <option key={member.staffId} value={member.staffId}>
                  {member.name}
                  {member.designation ? ` · ${member.designation}` : ""}
                </option>
              ))
            )}
          </select>
        </div>

        <div className={styles.field}>
          <span className={styles.fieldLabel} id={locationFieldId}>
            Location
          </span>
          <div
            className={styles.locationRow}
            role="group"
            aria-labelledby={locationFieldId}
          >
            {(["MWO", "Juhu"] as const).map((option) => (
              <button
                type="button"
                key={option}
                className={`${styles.locationButton} ${
                  location === option ? styles.locationActive : ""
                }`}
                aria-pressed={location === option}
                onClick={() => setLocation(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.field}>
          <span className={styles.fieldLabel}>Duty code</span>
          <div className={styles.dutyGrid}>
            {DUTY_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.code}
                className={styles.dutyOption}
                aria-label={`Add ${option.code} duty`}
                disabled={!canAdd}
                onClick={() => {
                  onStageCreate(staffId, target.date, location, option.code);
                  onClose();
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <p className={styles.hint}>
          Codes are shown exactly as recorded. The addition is staged until you
          submit the draft.
        </p>
      </MobileSheet>
    );
  }

  const entry = target.entry;
  const isPending = entry.isPendingCreate || entry.isPendingDelete;

  if (target.kind === "details") {
    return (
      <MobileSheet
        title="Duty details"
        subtitle={formatLongDate(entry.date)}
        onClose={onClose}
        footer={
          <>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
            >
              Close
            </button>
            {isPending ? (
              <button
                type="button"
                className={styles.dangerButton}
                onClick={() => {
                  onRemoveDraft(entry.draftId ?? entry.entryId);
                  onClose();
                }}
              >
                {entry.isPendingDelete ? "Undo removal" : "Remove addition"}
              </button>
            ) : canWrite ? (
              <button
                type="button"
                className={styles.primaryButton}
                onClick={() => onRequestEdit(entry)}
              >
                Edit duty
              </button>
            ) : null}
          </>
        }
      >
        <dl className={styles.detailsList}>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Staff</dt>
            <dd className={styles.detailsValue}>{entry.name}</dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Designation</dt>
            <dd className={styles.detailsValue}>
              {entry.designation || "Not recorded"}
            </dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Duty</dt>
            <dd className={styles.detailsValue}>
              <MobileDutyBadge
                code={entry.displayDuty}
                staged={entry.isStaged}
              />
            </dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Attendance</dt>
            <dd className={styles.detailsValue}>
              {onSaveAttendance && onClearAttendance ? (
                <AttendanceControl
                  staffId={entry.staffId}
                  staffName={entry.name}
                  date={entry.date}
                  record={attendanceRecord}
                  statuses={attendanceStatuses}
                  canWrite={canWriteAttendance}
                  onSave={onSaveAttendance}
                  onClear={onClearAttendance}
                />
              ) : null}
            </dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Location</dt>
            <dd className={styles.detailsValue}>{entry.location}</dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>Source</dt>
            <dd className={styles.detailsValue}>{entry.source}</dd>
          </div>
          <div className={styles.detailsRow}>
            <dt className={styles.detailsLabel}>State</dt>
            <dd className={styles.detailsValue}>{statusText(entry)}</dd>
          </div>
        </dl>
      </MobileSheet>
    );
  }

  return (
    <MobileSheet
      title="Edit duty"
      subtitle={`${entry.name} · ${entry.location} · ${formatLongDate(entry.date)}`}
      onClose={onClose}
      footer={
        <>
          {!entry.isPendingCreate ? (
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => {
                onStageDelete(entry.entryId);
                onClose();
              }}
            >
              Remove entry
            </button>
          ) : null}
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onClose}
          >
            Done
          </button>
        </>
      }
    >
      <p className={styles.hint}>
        Current code: <strong>{entry.displayDuty}</strong>. Choosing a code
        stages the change immediately.
      </p>

      <div className={styles.dutyGrid}>
        {DUTY_OPTIONS.map((option) => (
          <button
            type="button"
            key={option.code}
            className={`${styles.dutyOption} ${
              entry.displayDuty === option.code
                ? styles.dutyOptionActive
                : ""
            }`}
            aria-label={`Set duty to ${option.code}`}
            aria-pressed={entry.displayDuty === option.code}
            onClick={() => {
              onStageUpdate(entry.entryId, option.code, entry.location);
              onClose();
            }}
          >
            {option.label}
          </button>
        ))}
      </div>

      <p className={styles.hint}>
        Nothing is saved to the live roster until you review and submit the
        draft.
      </p>
    </MobileSheet>
  );
}
