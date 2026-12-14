"use client";

import {
  getLeaveMonthGrid,
  monthLabelFromKey,
  monthPartsFromKey,
} from "@/lib/leave/calendar";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { LeaveEventChip } from "./leave-event-chip";
import styles from "./leave-calendar.module.css";

type LeaveMonthViewProps = {
  month: string;
  leavesByDate: Map<string, LeaveRequest[]>;
  types: LeaveType[];
  today: string;
  onSelectDate: (date: string) => void;
  onSelectLeave: (leave: LeaveRequest) => void;
};

const MAX_CHIPS = 2;

export function LeaveMonthView({
  month,
  leavesByDate,
  types,
  today,
  onSelectDate,
  onSelectLeave,
}: LeaveMonthViewProps) {
  const parts = monthPartsFromKey(month);
  const monthLabel = monthLabelFromKey(month);
  const cells = parts
    ? getLeaveMonthGrid(parts.year, parts.monthIndex)
    : [];
  const weeks: typeof cells[] = [];
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7));
  }

  const weekdayCells = cells.slice(0, 7).map((cell) => cell.weekday);

  return (
    <div className={styles.monthWrap}>
      <table className={styles.monthTable}>
        <caption className="sr-only">Leave calendar for {monthLabel}</caption>
        <thead>
          <tr>
            {weekdayCells.map((weekday) => (
              <th key={weekday} scope="col" className={styles.weekdayHeader}>
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, weekIndex) => (
            <tr key={weekIndex}>
              {week.map((cell) => {
                const dayLeaves = leavesByDate.get(cell.date) ?? [];
                const visible = dayLeaves.slice(0, MAX_CHIPS);
                const hiddenCount = dayLeaves.length - visible.length;
                const isToday = cell.date === today;
                const label = `${cell.weekday} ${cell.day} ${monthLabel}${
                  isToday ? ", today" : ""
                }, ${dayLeaves.length} ${
                  dayLeaves.length === 1 ? "request" : "requests"
                }`;

                return (
                  <td
                    key={cell.date}
                    className={`${styles.dayCell} ${
                      cell.inMonth ? "" : styles.dayCellOutside
                    } ${cell.isWeekend ? styles.dayCellWeekend : ""}`}
                  >
                    <button
                      type="button"
                      className={`${styles.dayNumber} ${
                        isToday ? styles.dayNumberToday : ""
                      }`}
                      aria-label={label}
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => onSelectDate(cell.date)}
                    >
                      {cell.day}
                    </button>

                    <div className={styles.dayEvents}>
                      {visible.map((leave) => (
                        <LeaveEventChip
                          key={leave.id}
                          leave={leave}
                          types={types}
                          compact
                          onSelect={onSelectLeave}
                        />
                      ))}
                      {hiddenCount > 0 ? (
                        <button
                          type="button"
                          className={styles.moreButton}
                          aria-label={`Show ${hiddenCount} more leave requests on ${cell.date}`}
                          onClick={() => onSelectDate(cell.date)}
                        >
                          +{hiddenCount} more
                        </button>
                      ) : null}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
