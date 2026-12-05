"use client";

import { useMemo, useState } from "react";
import { DailyDutyBoard } from "@/components/roster/daily-duty-board";
import { BatchRosterGrid } from "@/components/roster/batch-roster-grid";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
import { DEFAULT_BATCH_ID, MOCK_BATCHES } from "@/data/mock-batches";
import { MOCK_OFFICIALS } from "@/data/mock-officials";
import {
  buildDailyDutyGroups,
  buildMockMonthRoster,
} from "@/data/mock-roster";
import {
  MONTH_LABELS,
  clampDateToMonth,
  formatLongDate,
  getCalendarDays,
  parseIsoDate,
  shiftDate,
  toIsoDate,
} from "@/lib/roster/calendar";

type RosterWorkspaceProps = {
  initialDate: string;
};

const FALLBACK_PARTS = { year: 2026, monthIndex: 11, day: 13 };

export function RosterWorkspace({ initialDate }: RosterWorkspaceProps) {
  const initialParts = parseIsoDate(initialDate);
  const [selectedBatchId, setSelectedBatchId] = useState(DEFAULT_BATCH_ID);
  const [selectedDate, setSelectedDate] = useState(() =>
    initialParts
      ? toIsoDate(initialParts.year, initialParts.monthIndex, initialParts.day)
      : toIsoDate(
          FALLBACK_PARTS.year,
          FALLBACK_PARTS.monthIndex,
          FALLBACK_PARTS.day,
        ),
  );

  const selectedParts = parseIsoDate(selectedDate) ?? FALLBACK_PARTS;
  const selectedBatch =
    MOCK_BATCHES.find((batch) => batch.id === selectedBatchId) ??
    MOCK_BATCHES[0];
  const monthLabel = `${MONTH_LABELS[selectedParts.monthIndex]} ${selectedParts.year}`;
  const dateLabel = formatLongDate(selectedDate);

  const batchOfficials = useMemo(
    () =>
      MOCK_OFFICIALS.filter(
        (official) => official.batchId === selectedBatchId,
      ),
    [selectedBatchId],
  );

  const monthRoster = useMemo(
    () =>
      buildMockMonthRoster(
        selectedBatchId,
        selectedParts.year,
        selectedParts.monthIndex,
      ),
    [selectedBatchId, selectedParts.year, selectedParts.monthIndex],
  );

  const calendarDays = useMemo(
    () => getCalendarDays(selectedParts.year, selectedParts.monthIndex),
    [selectedParts.year, selectedParts.monthIndex],
  );

  const dailyGroups = useMemo(
    () => buildDailyDutyGroups(monthRoster, selectedDate, selectedBatchId),
    [monthRoster, selectedDate, selectedBatchId],
  );

  function handleMonthChange(year: number, monthIndex: number) {
    setSelectedDate((current) => clampDateToMonth(current, year, monthIndex));
  }

  function handleDateChange(value: string) {
    if (parseIsoDate(value)) {
      setSelectedDate(value);
    }
  }

  function handleShiftDate(amount: number) {
    setSelectedDate((current) => shiftDate(current, amount));
  }

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">ADMIN · DUTY ROSTER</p>
        <h1>Duty roster</h1>
        <p className="page-heading-copy">
          Review the batch-wise monthly roster and the date-wise M, E and N
          duty arrangement.
        </p>
      </header>

      <section
        className="workspace-section"
        aria-labelledby="monthly-roster-heading"
      >
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Section A</p>
            <h2 id="monthly-roster-heading">
              Batch-wise monthly duty roster
            </h2>
            <p className="section-copy">
              Officials are rows and calendar dates are columns. Scroll
              horizontally to view the full month.
            </p>
          </div>
          <div className="section-context" aria-label="Current roster view">
            <span>{selectedBatch.label}</span>
            <span>{monthLabel}</span>
          </div>
        </div>

        <div className="section-body">
          <div className="roster-toolbar">
            <div className="control-field">
              <label htmlFor="batch-select">Batch</label>
              <select
                id="batch-select"
                value={selectedBatchId}
                onChange={(event) => setSelectedBatchId(event.target.value)}
              >
                {MOCK_BATCHES.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.label}
                  </option>
                ))}
              </select>
            </div>

            <MonthYearPicker
              year={selectedParts.year}
              monthIndex={selectedParts.monthIndex}
              onChange={handleMonthChange}
            />

            <p className="toolbar-note">
              {batchOfficials.length} officials · {calendarDays.length} days
            </p>
          </div>

          <BatchRosterGrid
            batch={selectedBatch}
            monthLabel={monthLabel}
            officials={batchOfficials}
            days={calendarDays}
            roster={monthRoster}
          />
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
              Officials assigned to M, E and N for the selected date. Only
              these three duty codes are listed below.
            </p>
          </div>
          <div className="section-context" aria-label="Current daily view">
            <span>{selectedBatch.label}</span>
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
              <span>{selectedBatch.label}</span>
            </p>
          </div>

          <DailyDutyBoard
            batch={selectedBatch}
            dateLabel={dateLabel}
            groups={dailyGroups}
          />
        </div>
      </section>
    </>
  );
}
