"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DailyDutyBoard } from "@/components/roster/daily-duty-board";
import { MonthlyRosterGrid } from "@/components/roster/monthly-roster-grid";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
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
} from "@/lib/roster/adapter";
import {
  createAbortController,
  fetchMonthlyRoster,
  RosterApiError,
} from "@/lib/api/client";

type RosterWorkspaceProps = {
  initialDate: string;
};

type ViewStatus = "idle" | "loading" | "error";

const FALLBACK_PARTS = { year: 2026, monthIndex: 11, day: 13 };

export function RosterWorkspace({ initialDate }: RosterWorkspaceProps) {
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

  const abortRef = useRef<ReturnType<typeof createAbortController> | null>(null);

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

  useEffect(() => {
    abortPrevious();
    const controller = createAbortController();
    abortRef.current = controller;

    fetchRoster(month, controller.signal).catch((err) => {
      if (controller.signal.aborted) return;
      handleApiError(err);
    });

    return () => {
      controller.abort();
    };
  }, [month, fetchRoster, abortPrevious]);

  function handleMonthChange(year: number, monthIndex: number) {
    const nextMonth = toIsoDate(year, monthIndex, 1).slice(0, 7);
    setMonth(nextMonth);
    setSelectedDate((current) => clampDateToMonth(current, year, monthIndex));
    setStatus("loading");
    setError(null);
  }

  function handleDateChange(value: string) {
    if (parseIsoDate(value)) {
      setSelectedDate(value);
    }
  }

  function handleShiftDate(amount: number) {
    setSelectedDate((current) => shiftDate(current, amount));
  }

  if (status === "error") {
    return (
      <>
        <header className="page-heading">
          <p className="eyebrow">ADMIN · DUTY ROSTER</p>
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
              {error?.details && error?.details.length > 0 ? (
                <>
                  <br />
                  {error?.details.map((detail, index) => (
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
          <p className="eyebrow">ADMIN · DUTY ROSTER</p>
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
        <p className="eyebrow">ADMIN · DUTY ROSTER</p>
        <h1>Duty roster</h1>
        <p className="page-heading-copy">
          Review the monthly roster and the date-wise duty arrangement.
        </p>
      </header>

      <section
        className="workspace-section"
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
          <div className="roster-toolbar">
            <MonthYearPicker
              year={selectedParts.year}
              monthIndex={selectedParts.monthIndex}
              onChange={handleMonthChange}
            />
            <p className="toolbar-note">
              {view.staff.length} staff members · {calendarDays.length} days
            </p>
          </div>

          {isEmpty ? (
            <p className="empty-state">
              No roster entries found for {monthLabel}.
            </p>
          ) : (
            <MonthlyRosterGrid
              monthLabel={monthLabel}
              staff={view.staff}

              days={calendarDays}
              view={view}
            />
          )}
        </div>
      </section>

      <section
        className="workspace-section"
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

          <DailyDutyBoard dateLabel={dateLabel} locations={locationsForDate} />
        </div>
      </section>
    </>
  );
}
