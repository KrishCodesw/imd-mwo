"use client";

import type { MobileDayEntry, MobileDayGroup } from "@/lib/roster/mobile";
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
import { MobileDutyBadge } from "./mobile-duty-badge";
import styles from "./mobile-roster.module.css";

type MobileDayAgendaProps = {
  date: string;
  dateLabel: string;
  groups: MobileDayGroup[];
  onlyMe: boolean;
  canWrite: boolean;
  editMode: boolean;
  leaveOverlay?: LeaveOverlay;
  attendanceOverlay?: AttendanceOverlay;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  onSaveAttendance: SaveAttendanceHandler;
  onClearAttendance: ClearAttendanceHandler;
  onOpenAttendancePanel?: (date: string, dateLabel: string) => void;
  onOpenEntry: (entry: MobileDayEntry) => void;
  onOpenAdd: (location: string) => void;
  onRemoveDraft: (identity: string) => void;
};

function stateLabel(entry: MobileDayEntry): string | null {
  if (entry.isPendingCreate) return "Pending add";
  if (entry.isPendingDelete) return "Removing";
  if (entry.isStaged) return "Staged";
  return null;
}

export function MobileDayAgenda({
  date,
  dateLabel,
  groups,
  onlyMe,
  canWrite,
  editMode,
  leaveOverlay,
  attendanceOverlay,
  attendanceStatuses = [],
  canWriteAttendance = false,
  onSaveAttendance,
  onClearAttendance,
  onOpenAttendancePanel,
  onOpenEntry,
  onOpenAdd,
  onRemoveDraft,
}: MobileDayAgendaProps) {
  const visibleGroups = groups.filter((group) => group.entries.length > 0);

  if (visibleGroups.length === 0) {
    return (
      <div className={styles.empty}>
        {onlyMe
          ? "You have no recorded duty entries for this date."
          : "No duty entries have been recorded for this date."}
        {canWrite && editMode ? (
          <div className={styles.emptyActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => onOpenAdd("MWO")}
            >
              + Add duty
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.agenda}>
      {canWriteAttendance && onOpenAttendancePanel ? (
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() =>
            onOpenAttendancePanel(date, dateLabel)
          }
        >
          Record attendance for {dateLabel}
        </button>
      ) : null}
      {visibleGroups.map((group) => (
        <section
          className={styles.group}
          key={group.location}
          aria-label={`${group.location} duties`}
        >
          <header className={styles.groupHeader}>
            <h3 className={styles.groupTitle}>{group.location}</h3>
            <span className={styles.groupCount}>
              {group.entries.length}{" "}
              {group.entries.length === 1 ? "entry" : "entries"}
            </span>
            {canWrite && editMode ? (
              <button
                type="button"
                className={styles.addButton}
                onClick={() => onOpenAdd(group.location)}
              >
                + Add
              </button>
            ) : null}
          </header>

          <ul className={styles.entryList}>
            {group.entries.map((entry) => {
              const pending = entry.isPendingCreate || entry.isPendingDelete;
              const label = stateLabel(entry);
              const approvedLeave = getApprovedLeaveFor(
                leaveOverlay,
                entry.staffId,
                entry.date,
              );
              const attendanceRecord = getAttendanceFor(
                attendanceOverlay,
                entry.staffId,
                entry.date,
              );

              return (
                <li
                  className={`${styles.entry} ${
                    entry.isPendingDelete ? styles.entryPendingDelete : ""
                  } ${entry.isPendingCreate ? styles.entryPendingCreate : ""}`}
                  key={entry.key}
                >
                  <button
                    type="button"
                    className={styles.entryMain}
                    aria-label={`${
                      pending
                        ? "Review"
                        : editMode
                          ? "Edit"
                          : "View"
                    } ${entry.displayDuty} for ${entry.name} on ${
                      entry.date
                    } at ${entry.location}`}
                    onClick={() => onOpenEntry(entry)}
                  >
                    <span className={styles.entryText}>
                      <span className={styles.entryName}>{entry.name}</span>
                      <span className={styles.entryDesignation}>
                        {entry.designation || entry.location}
                      </span>
                      <span className={styles.entryMeta}>
                        <span className={styles.entrySource}>
                          {entry.isPendingCreate
                            ? "Staged addition"
                            : entry.isPendingDelete
                              ? "Staged removal"
                              : `Source: ${entry.source}`}
                        </span>
                        {approvedLeave ? (
                          <span className={styles.entryLeave}>
                            <span aria-hidden="true">✓</span> Leave ·{" "}
                            {approvedLeave.type}
                          </span>
                        ) : null}
                      </span>
                    </span>

                    <span className={styles.entryDuty}>
                      {label ? (
                        <span className={styles.stagedBadge}>{label}</span>
                      ) : null}
                      <MobileDutyBadge
                        code={entry.displayDuty}
                        staged={entry.isStaged}
                      />
                      <span className={styles.chevron} aria-hidden="true">
                        ›
                      </span>
                    </span>
                  </button>

                  <div className={styles.entryAttendance}>
                    <AttendanceHoverChips
                      staffId={entry.staffId}
                      staffName={entry.name}
                      date={entry.date}
                      record={attendanceRecord}
                      statuses={attendanceStatuses}
                      canWrite={canWriteAttendance}
                      onSave={onSaveAttendance}
                      onClear={onClearAttendance}
                    />
                  </div>

                  {pending ? (
                    <button
                      type="button"
                      className={`${styles.entryAction} ${
                        entry.isPendingDelete ? styles.entryActionDanger : ""
                      }`}
                      aria-label={
                        entry.isPendingDelete
                          ? `Undo staged removal for ${entry.name}`
                          : `Remove staged addition for ${entry.name}`
                      }
                      onClick={() =>
                        onRemoveDraft(entry.draftId ?? entry.entryId)
                      }
                    >
                      {entry.isPendingDelete ? "Undo" : "Remove"}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
