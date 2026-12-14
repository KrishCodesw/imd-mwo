"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { canAccessPersonalLeave } from "@/lib/auth/access";
import { RosterApiError } from "@/lib/api/request";
import {
  approveLeaveRequest,
  fetchLeaveForMonth,
  fetchLeaveTypes,
  rejectLeaveRequest,
} from "@/lib/leave/api";
import {
  currentMonthKey,
  getLeaveWeekDays,
  getMonthsForDates,
  groupLeavesByDate,
  monthKeyFromDate,
  monthLabelFromKey,
  monthPartsFromKey,
  shiftMonthKey,
} from "@/lib/leave/calendar";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import {
  getTodayIso,
  MONTH_LABELS,
  clampDateToMonth,
  formatLongDate,
  parseIsoDate,
  shiftDate,
} from "@/lib/roster/calendar";
import { Drawer } from "@/components/ui/drawer";
import { LeaveCalendar, type LeaveViewMode } from "./leave-calendar";
import { LeaveEventDetail } from "./leave-event-detail";
import { LeaveFilters } from "./leave-filters";
import styles from "./leave-calendar.module.css";

type FetchStatus = "loading" | "idle" | "error";

function toApiError(err: unknown): RosterApiError {
  if (err instanceof RosterApiError) return err;
  return new RosterApiError(String(err ?? "Unknown error"), {
    code: "NETWORK_ERROR",
    status: 0,
  });
}

function weekLabel(anchorDate: string): string {
  const days = getLeaveWeekDays(anchorDate);
  if (days.length === 0) return formatLongDate(anchorDate);

  const first = parseIsoDate(days[0]!.date);
  const last = parseIsoDate(days[days.length - 1]!.date);
  if (!first || !last) return formatLongDate(anchorDate);

  if (first.monthIndex === last.monthIndex) {
    return `${first.day}–${last.day} ${MONTH_LABELS[first.monthIndex]} ${last.year}`;
  }

  return `${first.day} ${MONTH_LABELS[first.monthIndex]} – ${last.day} ${MONTH_LABELS[last.monthIndex]} ${last.year}`;
}

export function LeaveWorkspace() {
  const { user, canApproveLeave, canWriteLeave } = useAuth();
  const today = getTodayIso();

  const [month, setMonth] = useState(() => currentMonthKey());
  const [anchorDate, setAnchorDate] = useState(today);
  const [viewMode, setViewMode] = useState<LeaveViewMode>("month");

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [typesStatus, setTypesStatus] = useState<"loading" | "idle" | "error">(
    "loading",
  );
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [status, setStatus] = useState<FetchStatus>("loading");
  const [error, setError] = useState<RosterApiError | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<"idle" | "saving">("idle");
  const [actionError, setActionError] = useState<RosterApiError | null>(null);

  const roleLabel = user?.role === "EMPLOYEE" ? "EMPLOYEE" : "ADMIN";
  const canUsePersonalLeave = canAccessPersonalLeave(user, canWriteLeave);
  const loadedMonthsRef = useRef<string | null>(null);

  const viewMonths = useMemo(() => {
    if (viewMode === "month") return [month];
    if (viewMode === "week") {
      return getMonthsForDates(getLeaveWeekDays(anchorDate).map((day) => day.date));
    }
    return [monthKeyFromDate(anchorDate)];
  }, [viewMode, month, anchorDate]);

  const monthsKey = viewMonths.join(",");

  useEffect(() => {
    const controller = new AbortController();

    const loadTypes = async () => {
      setTypesStatus("loading");
      try {
        const loaded = await fetchLeaveTypes(controller.signal);
        if (controller.signal.aborted) return;
        setTypes(loaded);
        setTypesStatus("idle");
      } catch {
        if (controller.signal.aborted) return;
        // Types only improve labels. The calendar still renders leave codes.
        setTypesStatus("error");
      }
    };

    void loadTypes();
    return () => controller.abort();
  }, [refreshToken]);

  useEffect(() => {
    const controller = new AbortController();
    const months = monthsKey.split(",").filter(Boolean);

    const load = async () => {
      setStatus("loading");
      setError(null);

      // Never show records from a different period under the current heading.
      if (loadedMonthsRef.current !== monthsKey) setLeaves([]);

      try {
        const results = await Promise.all(
          months.map((key) => fetchLeaveForMonth(key, controller.signal)),
        );
        if (controller.signal.aborted) return;
        const unique = new Map<string, LeaveRequest>();
        for (const leave of results.flat()) unique.set(leave.id, leave);
        loadedMonthsRef.current = monthsKey;
        setLeaves([...unique.values()]);
        setStatus("idle");
      } catch (err) {
        if (controller.signal.aborted) return;
        // A failed request has no records. Keep the grid visible with no
        // events rather than showing stale or invented leave.
        loadedMonthsRef.current = monthsKey;
        setLeaves([]);
        setError(toApiError(err));
        setStatus("error");
      }
    };

    void load();
    return () => controller.abort();
  }, [monthsKey, refreshToken]);

  // Drafts are unsubmitted requests: they belong to the owner's history, not
  // the shared calendar. Only submitted and decided requests are displayed.
  const displayableLeaves = useMemo(
    () => leaves.filter((leave) => leave.status !== "draft"),
    [leaves],
  );

  const filteredLeaves = useMemo(
    () =>
      displayableLeaves.filter(
        (leave) =>
          (typeFilter === "all" || leave.type === typeFilter) &&
          (statusFilter === "all" || leave.status === statusFilter),
      ),
    [displayableLeaves, typeFilter, statusFilter],
  );

  const leavesByDate = useMemo(
    () => groupLeavesByDate(filteredLeaves),
    [filteredLeaves],
  );

  const selectedLeave = useMemo(
    () => leaves.find((leave) => leave.id === selectedId) ?? null,
    [leaves, selectedId],
  );

  const periodLabel =
    viewMode === "month"
      ? monthLabelFromKey(month)
      : viewMode === "week"
        ? weekLabel(anchorDate)
        : formatLongDate(anchorDate);

  const handleSelectDate = useCallback((date: string) => {
    setAnchorDate(date);
    setMonth(monthKeyFromDate(date));
    setViewMode("day");
  }, []);

  const handleSelectLeave = useCallback((leave: LeaveRequest) => {
    setSelectedId(leave.id);
    setActionError(null);
  }, []);

  const handleViewChange = useCallback(
    (mode: LeaveViewMode) => {
      setViewMode(mode);
      if (mode === "month") return;

      const parts = monthPartsFromKey(month);
      if (!parts) return;
      setAnchorDate((current) =>
        monthKeyFromDate(current) === month
          ? current
          : clampDateToMonth(current, parts.year, parts.monthIndex),
      );
    },
    [month],
  );

  const handleShift = useCallback(
    (amount: number) => {
      if (viewMode === "month") {
        const nextMonth = shiftMonthKey(month, amount);
        setMonth(nextMonth);
        const parts = monthPartsFromKey(nextMonth);
        if (parts) {
          setAnchorDate((current) =>
            clampDateToMonth(current, parts.year, parts.monthIndex),
          );
        }
        return;
      }

      const step = viewMode === "week" ? 7 : 1;
      const nextDate = shiftDate(anchorDate, amount * step);
      setAnchorDate(nextDate);
      setMonth(monthKeyFromDate(nextDate));
    },
    [viewMode, month, anchorDate],
  );

  const handleToday = useCallback(() => {
    const next = getTodayIso();
    setAnchorDate(next);
    setMonth(monthKeyFromDate(next));
  }, []);

  const handleRetry = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  const handleDecision = useCallback(
    async (kind: "approve" | "reject") => {
      if (!selectedLeave) return;
      setActionStatus("saving");
      setActionError(null);

      try {
        const updated =
          kind === "approve"
            ? await approveLeaveRequest(selectedLeave.id)
            : await rejectLeaveRequest(selectedLeave.id);
        setLeaves((current) =>
          current.map((leave) => (leave.id === updated.id ? updated : leave)),
        );
        setRefreshToken((token) => token + 1);
      } catch (err) {
        setActionError(toApiError(err));
      } finally {
        setActionStatus("idle");
      }
    },
    [selectedLeave],
  );

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">{roleLabel} · LEAVE</p>
        <h1>Leave calendar</h1>
        <p className="page-heading-copy">
          Review approved and pending leave. Admins can decide pending requests;
          approval records the vacated duty and does not change the roster.
        </p>
      </header>

      <section className="workspace-section" aria-labelledby="leave-calendar-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Calendar</p>
            <h2 id="leave-calendar-heading">Leave by date</h2>
            <p className="section-copy">
              Month, week and day views share the same API data. Type and status
              filters apply to the visible period.
            </p>
          </div>
          <div className="section-context" aria-label="Current leave period">
            <span>{periodLabel}</span>
          </div>
        </div>

        <div className="section-body">
          <div className={styles.toolbar}>
            <div className={styles.toolbarLeft}>
              <button
                type="button"
                className={styles.toolbarButton}
                onClick={handleToday}
              >
                Today
              </button>
              <div className={styles.navGroup}>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={
                    viewMode === "month"
                      ? "Previous month"
                      : viewMode === "week"
                        ? "Previous week"
                        : "Previous day"
                  }
                  onClick={() => handleShift(-1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={
                    viewMode === "month"
                      ? "Next month"
                      : viewMode === "week"
                        ? "Next week"
                        : "Next day"
                  }
                  onClick={() => handleShift(1)}
                >
                  →
                </button>
              </div>

              <div
                className={styles.segmented}
                role="group"
                aria-label="Calendar view"
              >
                {(["month", "week", "day"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`${styles.segment} ${
                      viewMode === mode ? styles.segmentActive : ""
                    }`}
                    aria-pressed={viewMode === mode}
                    onClick={() => handleViewChange(mode)}
                  >
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            {canUsePersonalLeave ? (
              <Link className={styles.primaryLink} href="/leave/requests">
                Request leave
              </Link>
            ) : null}
          </div>

          <LeaveFilters
            types={types}
            typeValue={typeFilter}
            statusValue={statusFilter}
            onTypeChange={setTypeFilter}
            onStatusChange={setStatusFilter}
            resultCount={filteredLeaves.length}
          />

          {status === "error" ? (
            <div
              className={`${styles.calendarNotice} ${styles.calendarNoticeError}`}
              role="alert"
            >
              <div>
                <h3>Unable to load leave</h3>
                <p>{error?.message ?? "The leave requests could not be loaded."}</p>
              </div>
              <button
                type="button"
                className={styles.calendarNoticeButton}
                onClick={handleRetry}
              >
                Retry
              </button>
            </div>
          ) : null}

          {typesStatus === "error" ? (
            <div
              className={`${styles.calendarNotice} ${styles.calendarNoticeWarning}`}
              role="status"
            >
              <p>
                Leave type names could not be loaded. Leave codes are shown
                instead.
              </p>
              <button
                type="button"
                className={styles.calendarNoticeButton}
                onClick={handleRetry}
              >
                Retry types
              </button>
            </div>
          ) : null}

          {status === "loading" ? (
            <p className={styles.calendarLoading} aria-live="polite">
              Loading leave for {periodLabel}…
            </p>
          ) : null}

          {status === "idle" && displayableLeaves.length === 0 ? (
            <div className={styles.calendarNotice} role="status">
              <div>
                <h3>No leave requests</h3>
                <p>
                  No leave requests are recorded for {periodLabel}. Pending and
                  approved leave will appear here.
                </p>
              </div>
            </div>
          ) : null}

          {status === "idle" &&
          displayableLeaves.length > 0 &&
          filteredLeaves.length === 0 ? (
            <div className={styles.calendarNotice} role="status">
              <div>
                <h3>No matching requests</h3>
                <p>
                  No leave requests match the selected type and status filters.
                </p>
              </div>
            </div>
          ) : null}

          <div aria-busy={status === "loading"}>
            <LeaveCalendar
              mode={viewMode}
              month={month}
              anchorDate={anchorDate}
              today={today}
              leavesByDate={leavesByDate}
              types={types}
              onSelectDate={handleSelectDate}
              onSelectLeave={handleSelectLeave}
            />
          </div>

          <div className={styles.legend} aria-label="Leave status legend">
            <span className={`${styles.legendItem} ${styles["tone-pending"]}`}>
              <span aria-hidden="true">◷</span> Pending
            </span>
            <span className={`${styles.legendItem} ${styles["tone-approved"]}`}>
              <span aria-hidden="true">✓</span> Approved
            </span>
            <span className={`${styles.legendItem} ${styles["tone-rejected"]}`}>
              <span aria-hidden="true">✕</span> Rejected
            </span>
            <span className={`${styles.legendItem} ${styles["tone-cancelled"]}`}>
              <span aria-hidden="true">⊘</span> Cancelled
            </span>
          </div>
        </div>
      </section>

      {selectedLeave ? (
        <Drawer
          title={selectedLeave.staff_name}
          subtitle="Leave request details"
          onClose={() => {
            setSelectedId(null);
            setActionError(null);
          }}
        >
          <LeaveEventDetail
            leave={selectedLeave}
            types={types}
            canApprove={canApproveLeave}
            actionStatus={actionStatus}
            actionError={actionError}
            onApprove={() => handleDecision("approve")}
            onReject={() => handleDecision("reject")}
          />
        </Drawer>
      ) : null}
    </>
  );
}
