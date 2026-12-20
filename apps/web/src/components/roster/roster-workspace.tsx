"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DailyDutyBoard } from "@/components/roster/daily-duty-board";
import { MonthlyRosterGrid } from "@/components/roster/monthly-roster-grid";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
import { EditModeToggle } from "@/components/roster/edit-mode-toggle";
import { DraftBar } from "@/components/roster/draft-bar";
import { TemplatePicker } from "@/components/roster/template-picker";
import { Discoverability } from "@/components/roster/discoverability";
import {
  MONTH_LABELS,
  clampDateToMonth,
  formatLongDate,
  getCalendarDays,
  parseIsoDate,
  shiftDate,
  toIsoDate,
} from "@/lib/roster/calendar";
import {
  adaptMonthlyRoster,
  getEntriesForDate,
  type MonthlyRosterView,
  type RosterEntryView,
} from "@/lib/roster/adapter";
import {
  draftCount,
  draftCreate,
  draftDelete,
  draftUpdate,
  loadDraft,
  removeDraftAction,
  saveDraft,
  clearDraft,
  validateDraft,
  type DraftState,
} from "@/lib/roster/draft";
import {
  createAbortController,
  createRosterEntry,
  deleteRosterEntry,
  fetchLeaveBlocks,
  fetchMonthlyRoster,
  RosterApiError,
  updateRosterEntry,
} from "@/lib/api/client";
import {
  clearAttendance,
  fetchAttendance,
  fetchAttendanceStatuses,
  saveAttendance,
} from "@/lib/attendance/api";
import type { RosterLocation } from "@/lib/api/types";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClearAttendanceHandler,
  SaveAttendanceHandler,
} from "@/lib/attendance/types";
import {
  buildAttendanceOverlay,
  withAttendanceRecord,
  withoutAttendanceRecord,
  type AttendanceOverlay,
} from "@/lib/roster/attendance-overlay";
import {
  buildLeaveOverlay,
  type LeaveOverlay,
} from "@/lib/roster/leave-overlay";
import { useAuth } from "@/lib/auth/provider";
import { downloadRosterExport } from "@/lib/roster/export";
import { useCompactViewport } from "@/lib/use-compact-viewport";
import { MobileRoster } from "@/components/roster/mobile/mobile-roster";
import { AttendanceDatePanel } from "@/components/roster/attendance/attendance-date-panel";

type RosterWorkspaceProps = {
  initialDate: string;
};

type ViewStatus = "idle" | "loading" | "error";
type SubmitStatus = "idle" | "submitting" | "submitted";

const FALLBACK_PARTS = { year: 2026, monthIndex: 11, day: 13 };

export function RosterWorkspace({ initialDate }: RosterWorkspaceProps) {
  const { user, canWriteRoster, canWriteAttendance } = useAuth();
  const isCompact = useCompactViewport();
  const roleLabel = user?.role === "EMPLOYEE" ? "EMPLOYEE" : "ADMIN";
  const initialParts = parseIsoDate(initialDate);
  const [selectedDate, setSelectedDate] = useState(() =>
    initialParts
      ? toIsoDate(initialParts.year, initialParts.monthIndex, initialParts.day)
      : toIsoDate(
          FALLBACK_PARTS.year,
          FALLBACK_PARTS.monthIndex,
          FALLBACK_PARTS.day,
        ),
  );

  const [month, setMonth] = useState(() =>
    initialParts
      ? toIsoDate(initialParts.year, initialParts.monthIndex, 1).slice(0, 7)
      : toIsoDate(FALLBACK_PARTS.year, FALLBACK_PARTS.monthIndex, 1).slice(0, 7),
  );

  const [view, setView] = useState<MonthlyRosterView | null>(null);
  const [status, setStatus] = useState<ViewStatus>("loading");
  const [error, setError] = useState<RosterApiError | null>(null);
  const [leaveOverlay, setLeaveOverlay] = useState<LeaveOverlay>(() => new Map());
  const [attendanceOverlay, setAttendanceOverlay] = useState<AttendanceOverlay>(
    () => new Map(),
  );
  const [attendanceStatuses, setAttendanceStatuses] = useState<
    AttendanceStatus[]
  >([]);
  const [attendanceState, setAttendanceState] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");
  const [attendanceStatusState, setAttendanceStatusState] = useState<
    "loading" | "ready" | "unavailable"
  >("loading");

  // Attendance date panel (Option A — primary bulk marking).
  const [attendancePanelDate, setAttendancePanelDate] = useState<{
    date: string;
    label: string;
  } | null>(null);

  // Edit mode + draft state
  const [editMode, setEditMode] = useState(false);
  const [draftState, setDraftState] = useState<DraftState>(() =>
    canWriteRoster ? loadDraft(month) : { actions: [] },
  );
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>("idle");
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  // Excel export of the month, mirroring the grid on screen.
  const [exportStatus, setExportStatus] = useState<"idle" | "exporting">("idle");
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  // Submitted actions kept temporarily so Cmd+Z / Ctrl+Z can reverse them
  const [submittedActions, setSubmittedActions] = useState<Array<{
    type: "create" | "update" | "delete";
    entryId: string;
    previousDuty?: string;
    previousLocation?: string;
    entryData?: RosterEntryView;
  }>>([]);

  const canUndo = submittedActions.length > 0;

  const abortRef = useRef<ReturnType<typeof createAbortController> | null>(null);
  const submitRef = useRef<ReturnType<typeof createAbortController> | null>(null);
  const editModeRef = useRef(editMode);
  const canUndoRef = useRef(false);
  const handleUndoRef = useRef(() => {});

  editModeRef.current = editMode;
  canUndoRef.current = canUndo;

  const draftActions = canWriteRoster ? draftState.actions : [];
  const effectiveEditMode = canWriteRoster && editMode;
  const hasDrafts = canWriteRoster && draftCount(draftState) > 0;

  const selectedParts = parseIsoDate(selectedDate) ?? FALLBACK_PARTS;
  const monthLabel = `${MONTH_LABELS[selectedParts.monthIndex]} ${selectedParts.year}`;
  const dateLabel = formatLongDate(selectedDate);
  const calendarDays = useMemo(
    () => getCalendarDays(selectedParts.year, selectedParts.monthIndex),
    [selectedParts.year, selectedParts.monthIndex],
  );

  const locationsForDate = useMemo(() => {
    if (!view) return [];
    return getEntriesForDate(view, selectedDate);
  }, [view, selectedDate]);

  const abortPrevious = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const fetchRoster = useCallback(
    (nextMonth: string, signal: AbortSignal) => {
      setStatus("loading");
      setError(null);
      return fetchMonthlyRoster(nextMonth, signal).then((roster) => {
        if (signal.aborted) return;
        setView(adaptMonthlyRoster(roster));
        setStatus("idle");
      });
    },
    [],
  );

  const retry = useCallback(() => {
    const controller = createAbortController();
    abortRef.current = controller;
    setStatus("loading");
    setError(null);
    fetchRoster(month, controller.signal).catch((err) => {
      if (controller.signal.aborted) return;
      handleApiError(err);
    });
  }, [month, fetchRoster]);

  function handleApiError(err: unknown): void {
    let apiError: RosterApiError;
    if (err instanceof RosterApiError) {
      apiError = err;
    } else {
      apiError = new RosterApiError(String(err ?? "Unknown error"), {
        code: "NETWORK_ERROR",
        status: 0,
      });
    }
    setError(apiError);
    setStatus("error");
  }

  /**
   * Downloads the month as an Excel workbook. The workbook mirrors this grid:
   * one worksheet per location, one row per staff member, one column per day.
   */
  const handleExport = useCallback(async () => {
    setExportStatus("exporting");
    setExportMessage(null);
    try {
      const filename = await downloadRosterExport(month);
      setExportMessage(`Saved ${filename}.`);
    } catch (err) {
      const apiError = err instanceof RosterApiError
        ? err
        : new RosterApiError(String(err ?? "Unknown error"), {
            code: "NETWORK_ERROR",
            status: 0,
          });
      setExportMessage(apiError.message);
    } finally {
      setExportStatus("idle");
    }
  }, [month]);

  useEffect(() => {
    abortPrevious();
    const controller = createAbortController();
    abortRef.current = controller;

    const loadRoster = async () => {
      try {
        await fetchRoster(month, controller.signal);
      } catch (err) {
        if (controller.signal.aborted) return;
        handleApiError(err);
      }
    };
    loadRoster();

    return () => {
      controller.abort();
    };
  }, [month, fetchRoster, abortPrevious]);

  // Load approved leave for the month. This is a read-only overlay: a failure
  // must never stop the roster from rendering.
  useEffect(() => {
    const controller = new AbortController();

    const loadLeave = async () => {
      try {
        const blocks = await fetchLeaveBlocks(month, controller.signal);
        if (controller.signal.aborted) return;
        setLeaveOverlay(buildLeaveOverlay(blocks));
      } catch {
        if (controller.signal.aborted) return;
        setLeaveOverlay(new Map());
      }
    };

    void loadLeave();
    return () => controller.abort();
  }, [month]);

  // Attendance is loaded per month. A failed request is shown as unavailable
  // rather than as an empty overlay, because no badge means NOT_RECORDED and
  // must never mask a fetch failure.
  useEffect(() => {
    const controller = new AbortController();

    const loadAttendance = async () => {
      try {
        const records = await fetchAttendance(month, controller.signal);
        if (controller.signal.aborted) return;
        setAttendanceOverlay(buildAttendanceOverlay(records));
        setAttendanceState("ready");
      } catch {
        if (controller.signal.aborted) return;
        setAttendanceOverlay(new Map());
        setAttendanceState("unavailable");
      }
    };

    void loadAttendance();
    return () => controller.abort();
  }, [month]);

  useEffect(() => {
    const controller = new AbortController();
    fetchAttendanceStatuses(controller.signal)
      .then((statuses) => {
        if (controller.signal.aborted) return;
        setAttendanceStatuses(statuses);
        setAttendanceStatusState("ready");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setAttendanceStatuses([]);
        setAttendanceStatusState("unavailable");
      });
    return () => controller.abort();
  }, []);

  const handleSaveAttendance: SaveAttendanceHandler = useCallback(
    async (input) => {
      const record: AttendanceRecord = await saveAttendance(input);
      setAttendanceOverlay((current) => withAttendanceRecord(current, record));
      return record;
    },
    [],
  );

  const handleClearAttendance: ClearAttendanceHandler = useCallback(
    async (staffId, date) => {
      await clearAttendance(staffId, date);
      setAttendanceOverlay((current) =>
        withoutAttendanceRecord(current, staffId, date),
      );
    },
    [],
  );

  // Open the date-centric attendance panel for bulk marking.
  const handleOpenAttendancePanel = useCallback(
    (date: string, label: string) => {
      setAttendancePanelDate({ date, label });
    },
    [],
  );

  const handleCloseAttendancePanel = useCallback(() => {
    setAttendancePanelDate(null);
  }, []);

  const attendanceNotice =
    attendanceState === "unavailable"
      ? "Attendance unavailable — attendance badges are not shown for this month."
      : canWriteAttendance && attendanceStatusState === "unavailable"
        ? "Attendance statuses unavailable — recording is disabled right now."
        : null;

  // Load draft when month changes. Drafts are an admin editing feature, so a
  // read-only user must never hydrate or see another user's staged changes.
  useEffect(() => {
    const initDraft = () => {
      setSelectedStaffId(null);
      setDraftState(canWriteRoster ? loadDraft(month) : { actions: [] });
    };
    initDraft();
  }, [month, canWriteRoster]);

  function handleMonthChange(year: number, monthIndex: number) {
    const nextMonth = toIsoDate(year, monthIndex, 1).slice(0, 7);
    setMonth(nextMonth);
    setSelectedDate((current) => clampDateToMonth(current, year, monthIndex));
    setStatus("loading");
    setError(null);
    setExportMessage(null);
  }

  function handleDateChange(value: string) {
    if (parseIsoDate(value)) {
      setSelectedDate(value);
    }
  }

  function handleShiftDate(amount: number) {
    setSelectedDate((current) => shiftDate(current, amount));
  }

  // Draft action handlers. The UI hides these controls from read-only users,
  // and each handler repeats the permission check so no code path can stage a
  // write without `roster:write`.
  const handleStageCreate = useCallback(
    (
      staffId: string,
      date: string,
      location: RosterLocation,
      duty: string,
    ) => {
      if (!canWriteRoster) return;
      setDraftState((current) => {
        const next = draftCreate(current, staffId, date, location, duty);
        saveDraft(month, next);
        return next;
      });
      setConflicts([]);
    },
    [month, canWriteRoster],
  );

  const handleStageUpdate = useCallback(
    (
      entryId: string,
      duty: string,
      location?: RosterLocation,
    ) => {
      if (!canWriteRoster) return;
      setDraftState((current) => {
        const next = draftUpdate(current, entryId, duty, location);
        saveDraft(month, next);
        return next;
      });
      setConflicts([]);
    },
    [month, canWriteRoster],
  );

  const handleStageDelete = useCallback(
    (entryId: string) => {
      if (!canWriteRoster) return;
      setDraftState((current) => {
        const next = draftDelete(current, entryId);
        saveDraft(month, next);
        return next;
      });
      setConflicts([]);
    },
    [month, canWriteRoster],
  );

  const handleRemoveDraft = useCallback(
    (identity: string) => {
      if (!canWriteRoster) return;
      setDraftState((current) => {
        const next = removeDraftAction(current, identity);
        saveDraft(month, next);
        return next;
      });
    },
    [month, canWriteRoster],
  );

  const handleToggleEditMode = useCallback(() => {
    if (!canWriteRoster) return;
    setEditMode((prev) => !prev);
    setConflicts([]);
  }, [canWriteRoster]);

  const handleDiscardAll = useCallback(() => {
    if (!canWriteRoster) return;
    setDraftState({ actions: [] });
    saveDraft(month, { actions: [] });
    setConflicts([]);
    setSelectedStaffId(null);
  }, [month, canWriteRoster]);

  const allEntries = useMemo(
    () => view?.days.flatMap((d) => d.entries) ?? [],
    [view],
  );

  // Submit staged actions in order. If one action fails, retain only the
  // failed and later actions so confirmed successful creates are not repeated.
  const handleSubmit = useCallback(async () => {
    if (!canWriteRoster) return;

    const conflicts = validateDraft(draftState, view?.staff ?? [], allEntries);
    if (conflicts.length > 0) {
      setConflicts(conflicts);
      return;
    }

    setSubmitStatus("submitting");
    const controller = createAbortController();
    submitRef.current = controller;
    const totalActions = draftState.actions.length;
    const undoInfo: Array<{
      type: "create" | "update" | "delete";
      entryId: string;
      previousDuty?: string;
      previousLocation?: string;
      entryData?: RosterEntryView;
    }> = [];
    const completedIndexes: number[] = [];

    try {
      for (const [actionIndex, action] of draftState.actions.entries()) {
        if (controller.signal.aborted) return;

        if (action.type === "create") {
          const result = await createRosterEntry(month, {
            staff_id: action.staffId,
            date: action.date,
            location: action.location,
            duty: action.duty,
          });
          const entryId = (result.entry as { id: string }).id;
          undoInfo.push({ type: "create", entryId });
        } else if (action.type === "update") {
          const existing = allEntries.find(
            (entry) => entry.entryId === action.entryId,
          );
          await updateRosterEntry(month, action.entryId, {
            duty: action.duty,
            ...(action.location ? { location: action.location } : {}),
          });
          undoInfo.push({
            type: "update",
            entryId: action.entryId,
            previousDuty: existing?.duty,
            previousLocation: existing?.location,
          });
        } else if (action.type === "delete") {
          const existing = allEntries.find(
            (entry) => entry.entryId === action.entryId,
          );
          await deleteRosterEntry(month, action.entryId);
          undoInfo.push({
            type: "delete",
            entryId: action.entryId,
            entryData: existing,
          });
        }

        completedIndexes.push(actionIndex);
      }

      if (!controller.signal.aborted) {
        clearDraft(month);
        setDraftState({ actions: [] });
        setSubmittedActions(undoInfo);
        setSubmitStatus("submitted");
        setConflicts([]);

        // Keep the success state visible briefly before exiting edit mode.
        setTimeout(() => {
          setEditMode(false);
          setSubmitStatus("idle");
        }, 800);

        const refreshController = createAbortController();
        fetchRoster(month, refreshController.signal).catch(() => {
          // The write succeeded. A later reload can refresh the view.
        });
      }
    } catch (_err) {
      if (controller.signal.aborted) return;

      const apiError =
        _err instanceof RosterApiError
          ? _err
          : new RosterApiError(String(_err ?? "Unknown error"), {
              code: "SUBMIT_ERROR",
              status: 0,
            });

      const completed = new Set(completedIndexes);
      const remainingState: DraftState = {
        actions: draftState.actions.filter(
          (_action, index) => !completed.has(index),
        ),
      };
      saveDraft(month, remainingState);
      setDraftState(remainingState);
      setSubmittedActions(undoInfo);

      const completedCount = completedIndexes.length;
      const remainingCount = remainingState.actions.length;
      const outcomeUnknown =
        apiError.code === "NETWORK_ERROR" ||
        apiError.status === 0 ||
        apiError.status >= 500;
      const progressMessage =
        completedCount > 0
          ? completedCount +
            " of " +
            totalActions +
            " changes were saved. " +
            remainingCount +
            " change(s) remain in the draft."
          : "No changes were confirmed as saved. All " +
            totalActions +
            " change(s) remain in the draft.";

      setConflicts([
        progressMessage,
        outcomeUnknown
          ? "The failed request may have reached the API. Reload the roster and check the affected entry before you retry it."
          : apiError.message,
        ...apiError.details.map(
          (detail) => detail.path + ": " + detail.message,
        ),
      ]);
      setSubmitStatus("idle");

      const refreshController = createAbortController();
      try {
        await fetchRoster(month, refreshController.signal);
      } catch {
        // Keep the remaining draft. The user can reload the month and inspect it.
      }
    }
  }, [canWriteRoster, draftState, month, view, allEntries, fetchRoster]);

  // Undo completed actions in reverse order and retain any failed reversal.
  const handleUndo = useCallback(async () => {
    if (!canWriteRoster || submittedActions.length === 0) return;

    const remainingUndo: typeof submittedActions = [];
    for (const action of [...submittedActions].reverse()) {
      try {
        if (action.type === "create") {
          await deleteRosterEntry(month, action.entryId);
        } else if (action.type === "update") {
          await updateRosterEntry(month, action.entryId, {
            duty: action.previousDuty ?? "",
            ...(action.previousLocation
              ? { location: action.previousLocation as RosterLocation }
              : {}),
          });
        } else if (action.type === "delete" && action.entryData) {
          await createRosterEntry(month, {
            staff_id: action.entryData.staffId,
            date: action.entryData.date,
            location: action.entryData.location,
            duty: action.entryData.duty,
          });
        }
      } catch {
        remainingUndo.push(action);
      }
    }

    setSubmittedActions(remainingUndo.reverse());
    const refreshController = createAbortController();
    try {
      await fetchRoster(month, refreshController.signal);
    } catch {
      // Keep the undo state so the user can retry after the roster reloads.
    }
    if (remainingUndo.length > 0) {
      setConflicts([
        "Some undo actions failed. Check the current roster before you try again.",
      ]);
    } else {
      setConflicts([]);
    }
  }, [submittedActions, month, fetchRoster, canWriteRoster]);

  handleUndoRef.current = handleUndo;

  // Global keyboard shortcuts:
  // ⌘K / Ctrl+K — toggle edit mode
  // Esc — cancel edit mode
  // ⌘Z / Ctrl+Z — undo last submit
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore when user is typing in an input/select
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const isMetaOrCtrl = event.metaKey || event.ctrlKey;

      if (isMetaOrCtrl && event.key === "k" && canWriteRoster) {
        event.preventDefault();
        setEditMode((prev) => !prev);
        setConflicts([]);
      }

      if (event.key === "Escape") {
        setEditMode(false);
        setConflicts([]);
      }

      if (isMetaOrCtrl && event.key === "z" && canWriteRoster && canUndoRef.current) {
        event.preventDefault();
        handleUndoRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canWriteRoster]);

  if (isCompact) {
    return (
      <MobileRoster
        roleLabel={roleLabel}
        month={month}
        monthLabel={monthLabel}
        selectedDate={selectedDate}
        view={view}
        status={status}
        error={error}
        onRetry={retry}
        canWriteRoster={canWriteRoster}
        leaveOverlay={leaveOverlay}
        attendanceOverlay={attendanceOverlay}
        attendanceStatuses={attendanceStatuses}
        canWriteAttendance={canWriteAttendance}
        attendanceNotice={attendanceNotice}
        onSaveAttendance={handleSaveAttendance}
        onClearAttendance={handleClearAttendance}
        onOpenAttendancePanel={handleOpenAttendancePanel}
        currentStaffId={user?.staff_id ?? null}
        currentStaffName={user?.name ?? null}
        editMode={effectiveEditMode}
        draftActions={draftActions}
        draftCount={draftCount(draftState)}
        conflicts={conflicts}
        submitStatus={submitStatus}
        canUndo={canUndo}
        onSelectDate={handleDateChange}
        onMonthChange={handleMonthChange}
        onToggleEditMode={handleToggleEditMode}
        onStageCreate={handleStageCreate}
        onStageUpdate={handleStageUpdate}
        onStageDelete={handleStageDelete}
        onRemoveDraft={handleRemoveDraft}
        onSubmit={handleSubmit}
        onDiscardAll={handleDiscardAll}
        onUndo={handleUndo}
        onDismissConflicts={() => setConflicts([])}
        onExport={handleExport}
        exportStatus={exportStatus}
      />
    );
  }

  if (status === "error") {
    return (
      <>
        <header className="page-heading">
          <p className="eyebrow">{roleLabel} · DUTY ROSTER</p>
          <h1>Duty roster</h1>
          <p className="page-heading-copy">
            Review the monthly roster and the date-wise duty arrangement.
          </p>
        </header>
        <section className="workspace-section" aria-labelledby="roster-error-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Roster</p>
              <h2 id="roster-error-heading">Unable to load roster</h2>
            </div>
          </div>
          <div className="section-body">
            <p className="error-message">
              {error?.message ?? "Failed to load the roster."}
              {error?.details && error.details.length > 0 ? (
                <>
                  <br />
                  {error.details.map((detail, index) => (
                    <span key={index}>
                      {` ${detail.path}: ${detail.message}`}
                    </span>
                  ))}
                </>
              ) : null}
            </p>
            <button type="button" className="primary-button" onClick={retry}>
              Retry
            </button>
          </div>
        </section>
      </>
    );
  }

  if (status === "loading" || !view) {
    return (
      <>
        <header className="page-heading">
          <p className="eyebrow">{roleLabel} · DUTY ROSTER</p>
          <h1>Duty roster</h1>
          <p className="page-heading-copy">
            Review the monthly roster and the date-wise duty arrangement.
          </p>
        </header>
        <section className="workspace-section" aria-labelledby="roster-loading-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Roster</p>
              <h2 id="roster-loading-heading">Loading roster</h2>
            </div>
          </div>
          <div className="section-body">
            <p className="loading-message">
              Loading roster for {monthLabel}…
            </p>
          </div>
        </section>
      </>
    );
  }

  const isEmpty = view.days.length === 0;

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">{roleLabel} · DUTY ROSTER</p>
        <h1>Duty roster</h1>
        <p className="page-heading-copy">
          Review the monthly roster and the date-wise duty arrangement.
        </p>
      </header>

      {hasDrafts && conflicts.length > 0 && (
        <section className="workspace-section" aria-labelledby="draft-conflicts-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Draft</p>
              <h2 id="draft-conflicts-heading">Cannot submit</h2>
            </div>
          </div>
          <div className="section-body">
            <ul className="conflict-list">
              {conflicts.map((msg, index) => (
                <li key={index} className="conflict-item">{msg}</li>
              ))}
            </ul>
            <button
              type="button"
              className="primary-button"
              onClick={() => setConflicts([])}
            >
              Dismiss
            </button>
          </div>
        </section>
      )}

      <section
        className="workspace-section fade-section"
        aria-labelledby="monthly-roster-heading"
      >
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Section A</p>
            <h2 id="monthly-roster-heading">Monthly duty roster</h2>
            <p className="section-copy">
              Staff are rows and calendar dates are columns. Each cell shows the
              duty code(s) recorded for that staff member on that date.
            </p>
          </div>
          <div className="section-context" aria-label="Current roster view">
            <span>{monthLabel}</span>
          </div>
        </div>

        <div className="section-body">
          {attendanceNotice ? (
            <p className="attendance-notice" role="status">
              {attendanceNotice}
            </p>
          ) : null}
          <div className="roster-toolbar">
            <div className="toolbar-left">
              {canWriteRoster ? (
                <>
                  <EditModeToggle
                    enabled={effectiveEditMode}
                    onChange={handleToggleEditMode}
                  />
                  <TemplatePicker
                    staff={view.staff}
                    selectedStaffId={selectedStaffId}
                    setSelectedStaffId={setSelectedStaffId}
                    onApplyTemplate={(staffId, date, location, duty) => {
                      handleStageCreate(staffId, date, location, duty);
                    }}
                    selectedDate={selectedDate}
                  />
                </>
              ) : (
                <div className="read-only-note">
                  <span className="read-only-badge">Read-only access</span>
                  <span className="read-only-help">
                    You can view the roster but not change it.
                  </span>
                </div>
              )}
            </div>
            <MonthYearPicker
              year={selectedParts.year}
              monthIndex={selectedParts.monthIndex}
              onChange={handleMonthChange}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={() => {
                void handleExport();
              }}
              disabled={exportStatus === "exporting" || view.days.length === 0}
            >
              {exportStatus === "exporting" ? "Exporting…" : "Export to Excel"}
            </button>
            <p className="toolbar-note">
              {view.staff.length} staff members · {calendarDays.length} days
              {hasDrafts ? ` · ${draftCount(draftState)} staged` : ""}
              {exportMessage ? ` · ${exportMessage}` : ""}
            </p>
          </div>

          {canWriteRoster && hasDrafts && (
            <DraftBar
              open={effectiveEditMode}
              actions={draftActions}
              staff={view.staff}
              entries={allEntries}
              count={draftCount(draftState)}
              onSubmit={handleSubmit}
              onDiscardAll={handleDiscardAll}
              onRemoveAction={handleRemoveDraft}
              submitting={submitStatus === "submitting"}
              success={submitStatus === "submitted"}
              onClose={() => setEditMode(false)}
            />
          )}

          {isEmpty ? (
            <p className="empty-state">
              No roster entries found for {monthLabel}.
              {editMode ? (
                <>
                  <br />
                  <span>Click a cell to add a duty entry.</span>
                </>
              ) : null}
            </p>
          ) : (
            <MonthlyRosterGrid
              monthLabel={monthLabel}
              staff={view.staff}
              days={calendarDays}
              view={view}
              editMode={effectiveEditMode}
              draftActions={draftActions}
              leaveOverlay={leaveOverlay}
              attendanceOverlay={attendanceOverlay}
              attendanceStatuses={attendanceStatuses}
              canWriteAttendance={canWriteAttendance}
              onSaveAttendance={handleSaveAttendance}
              onClearAttendance={handleClearAttendance}
              onOpenAttendancePanel={handleOpenAttendancePanel}
              onStageCreate={handleStageCreate}
              onStageUpdate={handleStageUpdate}
              onStageDelete={handleStageDelete}
              onStageRemoveDraft={handleRemoveDraft}
            />
          )}
        </div>
      </section>

      {attendancePanelDate && (
        <AttendanceDatePanel
          date={attendancePanelDate.date}
          dateLabel={attendancePanelDate.label}
          view={view}
          attendanceOverlay={attendanceOverlay}
          attendanceStatuses={attendanceStatuses}
          canWriteAttendance={canWriteAttendance}
          onSaveAttendance={handleSaveAttendance}
          onClearAttendance={handleClearAttendance}
          onClose={handleCloseAttendancePanel}
        />
      )}

      <section
        className="workspace-section fade-section"
        aria-labelledby="daily-duty-heading"
      >
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Section B</p>
            <h2 id="daily-duty-heading">Date-wise duty display</h2>
            <p className="section-copy">
              Duty entries recorded for the selected date, grouped by location.
            </p>
          </div>
          <div className="section-context" aria-label="Current daily view">
            <span>{dateLabel}</span>
          </div>
        </div>

        <div className="section-body">
          <div className="daily-toolbar">
            <div className="date-navigation">
              <button
                type="button"
                className="icon-button"
                onClick={() => handleShiftDate(-1)}
                aria-label="Previous day"
              >
                ←
              </button>

              <div className="control-field">
                <label htmlFor="duty-date">Date</label>
                <input
                  id="duty-date"
                  type="date"
                  value={selectedDate}
                  onChange={(event) => handleDateChange(event.target.value)}
                />
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={() => handleShiftDate(1)}
                aria-label="Next day"
              >
                →
              </button>
            </div>

            <p className="daily-context" aria-live="polite">
              <strong>{dateLabel}</strong>
            </p>
          </div>

          <DailyDutyBoard
            date={selectedDate}
            dateLabel={dateLabel}
            locations={locationsForDate}
            editMode={effectiveEditMode}
            draftActions={draftActions}
            leaveOverlay={leaveOverlay}
            attendanceOverlay={attendanceOverlay}
            attendanceStatuses={attendanceStatuses}
            canWriteAttendance={canWriteAttendance}
            onSaveAttendance={handleSaveAttendance}
            onClearAttendance={handleClearAttendance}
            onStageUpdate={handleStageUpdate}
            onStageDelete={handleStageDelete}
          />
        </div>
      </section>

      {canWriteRoster ? (
        <Discoverability
          editMode={effectiveEditMode}
          canUndo={canUndo}
          onUndo={handleUndo}
        />
      ) : null}
    </>
  );
}
