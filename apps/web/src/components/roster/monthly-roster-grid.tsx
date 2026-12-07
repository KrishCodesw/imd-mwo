"use client";

import { dutyClass } from "@/lib/roster/duties";
import type { CalendarDay } from "@/lib/roster/calendar";
import type { DutyCode } from "@/types/roster";
import type {
  MonthlyRosterView,
  RosterEntryView,
} from "@/lib/roster/adapter";
import { getEntriesByStaffAndDate } from "@/lib/roster/adapter";

const KNOWN_DUTY_CODES: readonly DutyCode[] = [
  "M",
  "E",
  "N",
  "M/N",
  "-",
  "OFF",
];

function isDutyCode(value: string): value is DutyCode {
  return KNOWN_DUTY_CODES.includes(value as DutyCode);
}

type MonthlyRosterGridProps = {
  monthLabel: string;
  staff: MonthlyRosterView["staff"];
  days: CalendarDay[];
  view: MonthlyRosterView;
};

function cellDuties(
  view: MonthlyRosterView,
  staffId: string,
  date: string,
): RosterEntryView[] {
  return getEntriesByStaffAndDate(view, staffId, date);
}

function cellTitle(
  staffName: string,
  date: string,
  entries: RosterEntryView[],
): string {
  if (entries.length === 0) {
    return `${staffName}, ${date}: no entry`;
  }
  return [
    `${staffName}, ${date}:`,
    ...entries.map(
      (entry) =>
        `  ${entry.date} ${entry.location} · ${entry.duty} · ${entry.source} (entry ${entry.entryId})`,
    ),
  ].join("\n");
}

export function MonthlyRosterGrid({
  monthLabel,
  staff,
  days,
  view,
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
                  const entries = cellDuties(view, member.staffId, day.date);
                  return (
                    <td
                      className={
                        day.isWeekend ? "duty-cell is-weekend" : "duty-cell"
                      }
                      key={`${member.staffId}-${day.date}`}
                      title={cellTitle(member.name, day.date, entries)}
                    >
                      {entries.length > 0 ? (
                        entries.map((entry, index) => (
                          <span
                            key={index}
                            className={`duty-code ${
                              isDutyCode(entry.duty)
                                ? dutyClass(entry.duty)
                                : ""
                            }`}
                          >
                            {entry.duty}
                          </span>
                        ))
                      ) : null}
                    </td>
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
