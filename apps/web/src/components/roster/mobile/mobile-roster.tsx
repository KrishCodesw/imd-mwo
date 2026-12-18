"use client";

import { useCallback, useMemo, useState } from "react";
import type { MonthlyRosterView } from "@/lib/roster/adapter";
import type { DraftAction } from "@/lib/roster/draft";
import type { RosterApiError } from "@/lib/api/client";
import type { RosterLocation } from "@/lib/api/types";
import type { LeaveOverlay } from "@/lib/roster/leave-overlay";
import type { AttendanceOverlay } from "@/lib/roster/attendance-overlay";
import {
  getAttendanceFor,
} from "@/lib/roster/attendance-overlay";
import type {
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import {
  formatLongDate,
  getTodayIso,
  parseIsoDate,
  shiftDate,
  toIsoDate,
} from "@/lib/roster/calendar";
import {
  formatShortDate,
  getDayEntryCount,
  getDaySummary,
  getMobileDayGroups,
  getMonthCalendarCells,
  getStaffMonthSchedule,
  getWeekDays,
  type DaySummary,
  type MobileDayEntry,
} from "@/lib/roster/mobile";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
import { MobileDayAgenda } from "./mobile-day-agenda";
import { MobileDraftReview, MobileDraftTray } from "./mobile-draft-tray";
import { MobileDutyBadge } from "./mobile-duty-badge";
import {
  MobileDutySheet,
  type MobileDutySheetTarget,
} from "./mobile-duty-sheet";
import { MobileMonthCalendar } from "./mobile-month-calendar";
import { MobileSheet } from "./mobile-sheet";
import { MobileWeekStrip } from "./mobile-week-strip";
import styles from "./mobile-roster.module.css";

type RosterStatus = "idle" | "loading" | "error";
type SubmitStatus = "idle" | "submitting" | "submitted";
type ViewMode = "day" | "month";

type MobileRosterProps = {
  roleLabel: string;
  month: string;
  monthLabel: string;
  selectedDate: string;
  view: MonthlyRosterView | null;
  status: RosterStatus;
  error: RosterApiError | null;
  onRetry: () => void;
  canWriteRoster: boolean;
  currentStaffId: string | null;
  currentStaffName: string | null;
  leaveOverlay?: LeaveOverlay;
  attendanceOverlay?: AttendanceOverlay;
  attendanceStatuses?: AttendanceStatus[];
  canWriteAttendance?: boolean;
  attendanceNotice?: string | null;
  onSaveAttendance: SaveAttendanceHandler;
  onClearAttendance: ClearAttendanceHandler;
  editMode: boolean;
  draftActions: DraftAction[];
  draftCount: number;
  conflicts: string[];
  submitStatus: SubmitStatus;
  canUndo: boolean;
  onSelectDate: (date: string) => void;
  onMonthChange: (year: number, monthIndex: number) => void;
  onToggleEditMode: () => void;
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
  onSubmit: () => void | Promise<void>;
  onDiscardAll: () => void;
  onUndo: () => void;
  onDismissConflicts: () => void;
  /** Downloads the month as an Excel workbook that mirrors the grid. */
  onExport: () => void | Promise<void>;
  exportStatus: "idle" | "exporting";
  onOpenAttendancePanel?: (date: string, dateLabel: string) => void;
};

const FALLBACK_PARTS = { year: 2026, monthIndex: 11, day: 13 };

function shiftMonth(
  month: string,
  amount: number,
): { year: number; monthIndex: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;

  const next = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + amount, 1),
  );

  return {
    year: next.getUTCFullYear(),
    monthIndex: next.getUTCMonth(),
  };
}

export function MobileRoster({
  roleLabel,
  month,
  monthLabel,
  selectedDate,
  view,
  status,
  error,
  onRetry,
  canWriteRoster,
  currentStaffId,
  currentStaffName,
  leaveOverlay,
  attendanceOverlay,
  attendanceStatuses = [],
  canWriteAttendance = false,
  attendanceNotice,
  onSaveAttendance,
  onClearAttendance,
  onOpenAttendancePanel,
  editMode,
  draftActions,
  draftCount,
  conflicts,
  submitStatus,
  canUndo,
  onSelectDate,
  onMonthChange,
  onToggleEditMode,
  onStageCreate,
  onStageUpdate,
  onStageDelete,
  onRemoveDraft,
  onSubmit,
  onDiscardAll,
  onUndo,
  onDismissConflicts,
  onExport,
  exportStatus,
}: MobileRosterProps) {
  const [mode, setMode] = useState<ViewMode>("day");
  const [onlyMe, setOnlyMe] = useState(false);
  const [sheet, setSheet] = useState<MobileDutySheetTarget | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const [draftOpen, setDraftOpen] = useState(false);
  const [undoHidden, setUndoHidden] = useState(false);

  const selectedParts =
    parseIsoDate(selectedDate) ??
    parseIsoDate(`${month}-01`) ??
    FALLBACK_PARTS;
  const today = getTodayIso();
  const filterStaffId = onlyMe ? currentStaffId : null;

  const weekDays = useMemo(
    () => (view ? getWeekDays(selectedDate) : []),
    [view, selectedDate],
  );
  const weekCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!view) return counts;

    for (const day of weekDays) {
      counts[day.date] = getDayEntryCount(view, day.date, filterStaffId ?? undefined);
    }
    return counts;
  }, [view, weekDays, filterStaffId]);

  const monthCells = useMemo(
    () => getMonthCalendarCells(selectedParts.year, selectedParts.monthIndex),
    [selectedParts.year, selectedParts.monthIndex],
  );
  const monthCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!view) return counts;

    for (const cell of monthCells) {
      counts[cell.date] = getDayEntryCount(
        view,
        cell.date,
        filterStaffId ?? undefined,
      );
    }
    return counts;
  }, [view, monthCells, filterStaffId]);

  const daySummary = useMemo<DaySummary>(() => {
    if (!view) return { total: 0, locations: [] };
    return getDaySummary(view, selectedDate, filterStaffId ?? undefined);
  }, [view, selectedDate, filterStaffId]);

  const staffSchedule = useMemo(() => {
    if (!view || !onlyMe || !currentStaffId) return [];
    return getStaffMonthSchedule(view, currentStaffId);
  }, [view, onlyMe, currentStaffId]);

  const groups = useMemo(() => {
    if (!view) return [];
    return getMobileDayGroups(view, selectedDate, draftActions, {
      staffId: filterStaffId ?? undefined,
      fallbackStaff:
        currentStaffId && currentStaffName
          ? {
              staffId: currentStaffId,
              name: currentStaffName,
            }
          : undefined,
    });
  }, [
    view,
    selectedDate,
    draftActions,
    filterStaffId,
    currentStaffId,
    currentStaffName,
  ]);

  const allEntries = useMemo(
    () => view?.days.flatMap((day) => day.entries) ?? [],
    [view],
  );

  const reviewStaff = useMemo(() => {
    if (!view) return [];
    const staff = [...view.staff];
    if (
      currentStaffId &&
      !staff.some((member) => member.staffId === currentStaffId)
    ) {
      staff.unshift({
        staffId: currentStaffId,
        name: currentStaffName ?? "You",
        designation: "",
      });
    }
    return staff;
  }, [view, currentStaffId, currentStaffName]);

  const dayEntryCount = groups.reduce(
    (total, group) => total + group.entries.length,
    0,
  );
  const hasConflicts = conflicts.length > 0;
  const hasOverlay = Boolean(sheet || monthOpen || draftOpen);
  const sheetKey = sheet
    ? sheet.kind === "add"
      ? `add-${sheet.date}-${sheet.location}`
      : `${sheet.kind}-${sheet.entry.key}`
    : "closed";

  const openSheet = useCallback((target: MobileDutySheetTarget) => {
    setMonthOpen(false);
    setDraftOpen(false);
    setSheet(target);
  }, []);

  const openDraftReview = useCallback(() => {
    setSheet(null);
    setMonthOpen(false);
    setDraftOpen(true);
  }, []);

  const openMonthPicker = useCallback(() => {
    setSheet(null);
    setDraftOpen(false);
    setMonthOpen(true);
  }, []);

  const handlePickDate = useCallback(
    (date: string) => {
      const parts = parseIsoDate(date);
      if (!parts) return;

      const targetMonth = toIsoDate(parts.year, parts.monthIndex, 1).slice(
        0,
        7,
      );
      if (targetMonth !== month) {
        setSheet(null);
        setMonthOpen(false);
        onMonthChange(parts.year, parts.monthIndex);
      }
      onSelectDate(date);
      setMode("day");
    },
    [month, onMonthChange, onSelectDate],
  );

  const handleToday = useCallback(() => {
    handlePickDate(getTodayIso());
  }, [handlePickDate]);

  const handleShiftDay = useCallback(
    (amount: number) => {
      handlePickDate(shiftDate(selectedDate, amount));
    },
    [handlePickDate, selectedDate],
  );

  const handleShiftWeek = useCallback(
    (amount: number) => {
      handlePickDate(shiftDate(selectedDate, amount));
    },
    [handlePickDate, selectedDate],
  );

  const handleMonthShift = useCallback(
    (amount: number) => {
      const next = shiftMonth(month, amount);
      if (!next) return;

      setSheet(null);
      setMonthOpen(false);
      onMonthChange(next.year, next.monthIndex);
    },
    [month, onMonthChange],
  );

  const handleToggleEdit = useCallback(() => {
    if (!canWriteRoster) return;
    if (editMode) setSheet(null);
    onToggleEditMode();
  }, [canWriteRoster, editMode, onToggleEditMode]);

  const handleOpenEntry = useCallback(
    (entry: MobileDayEntry) => {
      if (entry.isPendingCreate || entry.isPendingDelete) {
        openSheet({ kind: "details", entry });
        return;
      }

      openSheet({ kind: editMode ? "entry" : "details", entry });
    },
    [editMode, openSheet],
  );

  const handleRequestEdit = useCallback(
    (entry: MobileDayEntry) => {
      if (!canWriteRoster) return;
      if (entry.isPendingCreate || entry.isPendingDelete) {
        openSheet({ kind: "details", entry });
        return;
      }
      if (!editMode) onToggleEditMode();
      openSheet({ kind: "entry", entry });
    },
    [canWriteRoster, editMode, onToggleEditMode, openSheet],
  );

  const handleOpenAdd = useCallback(
    (location: string) => {
      if (!canWriteRoster) return;
      openSheet({
        kind: "add",
        date: selectedDate,
        location: location === "Juhu" ? "Juhu" : "MWO",
        staffId: onlyMe && currentStaffId ? currentStaffId : undefined,
      });
    },
    [canWriteRoster, currentStaffId, onlyMe, openSheet, selectedDate],
  );

  const handleSubmitFromReview = useCallback(async () => {
    setUndoHidden(false);
    await onSubmit();
    setDraftOpen(false);
  }, [onSubmit]);

  const handleDiscardAll = useCallback(() => {
    onDiscardAll();
    setDraftOpen(false);
  }, [onDiscardAll]);

  const undoVisible = canUndo && !undoHidden && draftCount === 0;
  const isToday = selectedDate === today;

  return (
    <div
      className={`${styles.mobileRoster} ${
        draftCount > 0 ? styles.withTray : ""
      }`}
    >
      <header className={styles.header}>
        <p className="eyebrow">{roleLabel} · DUTY ROSTER</p>
        <div className={styles.headerTop}>
          <h1 className={styles.title}>Duty roster</h1>
          <button
            type="button"
            className={styles.todayButton}
            onClick={handleToday}
          >
            Today
          </button>
        </div>
        <p className={styles.copy}>
          Review the day&apos;s duties or open the month calendar. Admins can
          stage a change, review it, then submit it.
        </p>
      </header>

      <div className={styles.controls} aria-label="Roster controls">
        <div className={styles.monthRow}>
          <button
            type="button"
            className={styles.monthNavButton}
            aria-label="Previous month"
            onClick={() => handleMonthShift(-1)}
          >
            ‹
          </button>
          <button
            type="button"
            className={styles.monthTitle}
            aria-haspopup="dialog"
            onClick={openMonthPicker}
          >
            {monthLabel}
          </button>
          <button
            type="button"
            className={styles.monthNavButton}
            aria-label="Next month"
            onClick={() => handleMonthShift(1)}
          >
            ›
          </button>
        </div>

        <div className={styles.modeRow}>
          <div
            className={styles.segmented}
            role="group"
            aria-label="Roster view"
          >
            <button
              type="button"
              className={`${styles.segment} ${
                mode === "day" ? styles.segmentActive : ""
              }`}
              aria-pressed={mode === "day"}
              onClick={() => setMode("day")}
            >
              Day
            </button>
            <button
              type="button"
              className={`${styles.segment} ${
                mode === "month" ? styles.segmentActive : ""
              }`}
              aria-pressed={mode === "month"}
              onClick={() => setMode("month")}
            >
              Month
            </button>
          </div>

          {currentStaffId ? (
            <button
              type="button"
              className={`${styles.filterButton} ${
                onlyMe ? styles.filterActive : ""
              }`}
              aria-pressed={onlyMe}
              onClick={() => setOnlyMe((current) => !current)}
            >
              Only me
            </button>
          ) : null}

          {canWriteRoster ? (
            <button
              type="button"
              className={`${styles.editButton} ${
                editMode ? styles.editActive : ""
              }`}
              aria-pressed={editMode}
              onClick={handleToggleEdit}
            >
              {editMode ? "Editing" : "Edit"}
            </button>
          ) : (
            <span className={styles.readOnly}>Read-only</span>
          )}

          <button
            type="button"
            className={styles.filterButton}
            onClick={() => {
              void onExport();
            }}
            disabled={exportStatus === "exporting" || !view || view.days.length === 0}
          >
            {exportStatus === "exporting" ? "Exporting…" : "Export"}
          </button>
        </div>
      </div>

      {attendanceNotice ? (
        <p className={styles.attendanceNotice} role="status">
          {attendanceNotice}
        </p>
      ) : null}

      {view && hasConflicts && draftCount > 0 && !hasOverlay ? (
        <div className={styles.alert} role="alert">
          <p className={styles.alertTitle}>Draft needs attention</p>
          <p>{conflicts[0]}</p>
          <div className={styles.alertActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onDismissConflicts}
            >
              Dismiss
            </button>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={openDraftReview}
            >
              Review
            </button>
          </div>
        </div>
      ) : null}

      {status === "error" ? (
        <section className={styles.errorPanel} aria-labelledby="mobile-error-heading">
          <h2 id="mobile-error-heading">Unable to load roster</h2>
          <p className={styles.errorMessage}>
            {error?.message ?? "Failed to load the roster."}
          </p>
          {error?.details && error.details.length > 0 ? (
            <ul>
              {error.details.map((detail, index) => (
                <li key={index}>
                  {detail.path}: {detail.message}
                </li>
              ))}
            </ul>
          ) : null}
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onRetry}
          >
            Retry
          </button>
        </section>
      ) : status === "loading" || !view ? (
        <section
          className={styles.loadingPanel}
          aria-busy="true"
          aria-live="polite"
        >
          <span>Loading roster for {monthLabel}…</span>
          <span className={styles.skeletonLine} aria-hidden="true" />
          <span
            className={`${styles.skeletonLine} ${styles.skeletonLineShort}`}
            aria-hidden="true"
          />
        </section>
      ) : mode === "day" ? (
        <section className={styles.daySection} aria-label="Day roster">
          <MobileWeekStrip
            selectedDate={selectedDate}
            today={today}
            entryCounts={weekCounts}
            onSelectDate={handlePickDate}
            onShiftWeek={handleShiftWeek}
          />

          <div className={styles.dayHeading}>
            <button
              type="button"
              className={styles.navButton}
              aria-label="Previous day"
              onClick={() => handleShiftDay(-1)}
            >
              ‹
            </button>
            <div className={styles.dayHeadingText}>
              <h2 className={styles.dayTitle}>
                {formatLongDate(selectedDate)}
                {isToday ? (
                  <span className={styles.todayBadge}>Today</span>
                ) : null}
              </h2>
              <p className={styles.dayMeta} aria-live="polite">
                {dayEntryCount}{" "}
                {dayEntryCount === 1 ? "entry" : "entries"}
                {onlyMe ? " for you" : ""}
              </p>
            </div>
            <button
              type="button"
              className={styles.navButton}
              aria-label="Next day"
              onClick={() => handleShiftDay(1)}
            >
              ›
            </button>
          </div>

          <MobileDayAgenda
            date={selectedDate}
            dateLabel={formatLongDate(selectedDate)}
            groups={groups}
            onlyMe={onlyMe}
            canWrite={canWriteRoster}
            editMode={editMode}
            leaveOverlay={leaveOverlay}
            attendanceOverlay={attendanceOverlay}
            attendanceStatuses={attendanceStatuses}
            canWriteAttendance={canWriteAttendance}
            onSaveAttendance={onSaveAttendance}
            onClearAttendance={onClearAttendance}
            onOpenAttendancePanel={onOpenAttendancePanel}
            onOpenEntry={handleOpenEntry}
            onOpenAdd={handleOpenAdd}
            onRemoveDraft={onRemoveDraft}
          />
        </section>
      ) : (
        <section className={styles.monthView} aria-label="Month roster">
          <MobileMonthCalendar
            year={selectedParts.year}
            monthIndex={selectedParts.monthIndex}
            selectedDate={selectedDate}
            today={today}
            entryCounts={monthCounts}
            onSelectDate={handlePickDate}
          />

          <section
            className={styles.monthSummary}
            aria-label="Selected date summary"
          >
            <div className={styles.monthSummaryText}>
              <p className={styles.monthSummaryDate}>
                {formatLongDate(selectedDate)}
              </p>
              <p className={styles.monthSummaryMeta}>
                {daySummary.total === 0
                  ? "No recorded entries"
                  : `${daySummary.total} ${
                      daySummary.total === 1 ? "entry" : "entries"
                    }`}
                {daySummary.locations.length > 0
                  ? ` · ${daySummary.locations
                      .map((item) => `${item.location} ${item.count}`)
                      .join(" · ")}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              className={`${styles.secondaryButton} ${styles.monthSummaryButton}`}
              onClick={() => setMode("day")}
            >
              View day
            </button>
          </section>

          {onlyMe && currentStaffId ? (
            <section
              className={styles.myDuties}
              aria-label="My duties this month"
            >
              <div className={styles.myDutiesHeader}>
                <h3 className={styles.myDutiesTitle}>
                  My duties in {monthLabel}
                </h3>
                <span className={styles.myDutiesCount}>
                  {staffSchedule.length}{" "}
                  {staffSchedule.length === 1 ? "entry" : "entries"}
                </span>
              </div>

              {staffSchedule.length === 0 ? (
                <p className={styles.myDutiesEmpty}>
                  No duties recorded for you this month.
                </p>
              ) : (
                <ul className={styles.myDutiesList}>
                  {staffSchedule.map((entry) => (
                    <li key={entry.entryId}>
                      <button
                        type="button"
                        className={styles.myDutiesRow}
                        aria-label={`Open ${formatLongDate(entry.date)}: ${
                          entry.duty
                        } duty at ${entry.location}`}
                        onClick={() => handlePickDate(entry.date)}
                      >
                        <span className={styles.myDutiesDate}>
                          {formatShortDate(entry.date)}
                        </span>
                        <MobileDutyBadge code={entry.duty} />
                        <span className={styles.myDutiesLocation}>
                          {entry.location}
                        </span>
                        <span className={styles.chevron} aria-hidden="true">
                          ›
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          <p className={styles.hint}>
            {onlyMe
              ? "Counts show your recorded entries. "
              : "Counts show all recorded entries. "}
            Tap a date to open the day agenda.
            {canWriteRoster && editMode
              ? " Edit mode stays on for the day you open."
              : ""}
          </p>
        </section>
      )}

      {view && draftCount > 0 && canWriteRoster ? (
        <MobileDraftTray
          count={draftCount}
          hasConflicts={hasConflicts}
          submitting={submitStatus === "submitting"}
          onReview={openDraftReview}
        />
      ) : null}

      {view && undoVisible ? (
        <div className={styles.undoToast} role="status">
          <span className={styles.undoText}>Changes submitted.</span>
          <button
            type="button"
            className={styles.undoButton}
            onClick={onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            className={styles.toastClose}
            aria-label="Dismiss undo"
            onClick={() => setUndoHidden(true)}
          >
            ✕
          </button>
        </div>
      ) : null}

      {monthOpen ? (
        <MobileSheet
          title="Choose month"
          onClose={() => setMonthOpen(false)}
        >
          <div className={styles.monthPicker}>
            <MonthYearPicker
              year={selectedParts.year}
              monthIndex={selectedParts.monthIndex}
              onChange={(year, monthIndex) => {
                setSheet(null);
                setMonthOpen(false);
                onMonthChange(year, monthIndex);
              }}
            />
          </div>
        </MobileSheet>
      ) : null}

      {view && sheet ? (
        <MobileDutySheet
          key={sheetKey}
          target={sheet}
          view={view}
          currentStaffId={currentStaffId}
          currentStaffName={currentStaffName}
          canWrite={canWriteRoster}
          attendanceRecord={
            sheet.kind === "add"
              ? null
              : getAttendanceFor(
                  attendanceOverlay,
                  sheet.entry.staffId,
                  sheet.entry.date,
                )
          }
          attendanceStatuses={attendanceStatuses}
          canWriteAttendance={canWriteAttendance}
          onSaveAttendance={onSaveAttendance}
          onClearAttendance={onClearAttendance}
          onClose={() => setSheet(null)}
          onRequestEdit={handleRequestEdit}
          onStageCreate={onStageCreate}
          onStageUpdate={onStageUpdate}
          onStageDelete={onStageDelete}
          onRemoveDraft={onRemoveDraft}
        />
      ) : null}

      {view && draftOpen ? (
        <MobileDraftReview
          actions={draftActions}
          staff={reviewStaff}
          entries={allEntries}
          conflicts={conflicts}
          submitting={submitStatus === "submitting"}
          success={submitStatus === "submitted"}
          onClose={() => {
            if (submitStatus !== "submitting") setDraftOpen(false);
          }}
          onSubmit={handleSubmitFromReview}
          onDiscardAll={handleDiscardAll}
          onRemoveAction={onRemoveDraft}
        />
      ) : null}
    </div>
  );
}
