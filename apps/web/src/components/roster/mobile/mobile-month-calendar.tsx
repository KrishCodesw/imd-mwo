"use client";

import { WEEKDAY_LABELS } from "@/lib/roster/calendar";
import { getMonthCalendarCells } from "@/lib/roster/mobile";
import styles from "./mobile-roster.module.css";

type MobileMonthCalendarProps = {
  year: number;
  monthIndex: number;
  selectedDate: string;
  today: string;
  entryCounts: Record<string, number>;
  onSelectDate: (date: string) => void;
};

export function MobileMonthCalendar({
  year,
  monthIndex,
  selectedDate,
  today,
  entryCounts,
  onSelectDate,
}: MobileMonthCalendarProps) {
  const cells = getMonthCalendarCells(year, monthIndex);

  return (
    <section className={styles.monthView} aria-label="Month calendar">
      <div className={styles.weekdayHeader} aria-hidden="true">
        {WEEKDAY_LABELS.map((label) => (
          <span className={styles.weekdayCell} key={label}>
            {label}
          </span>
        ))}
      </div>

      <div className={styles.monthGrid}>
        {cells.map((cell) => {
          const selected = cell.date === selectedDate;
          const count = entryCounts[cell.date] ?? 0;

          return (
            <button
              type="button"
              key={cell.date}
              className={`${styles.monthCell} ${
                cell.inMonth ? "" : styles.monthCellOutside
              } ${selected ? styles.monthCellSelected : ""} ${
                cell.date === today ? styles.monthCellToday : ""
              }`}
              aria-pressed={selected}
              aria-current={cell.date === today ? "date" : undefined}
              aria-label={`${cell.weekday} ${cell.day}${
                count > 0
                  ? `, ${count} recorded ${count === 1 ? "entry" : "entries"}`
                  : ""
              }${cell.inMonth ? "" : ", outside this month"}`}
              onClick={() => onSelectDate(cell.date)}
            >
              <span className={styles.monthDay}>{cell.day}</span>
              {count > 0 ? (
                <span className={styles.monthCount} aria-hidden="true">
                  {count > 99 ? "99+" : count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <ul className={styles.legend}>
        <li>
          <span className={styles.entryDot} aria-hidden="true" />
          The number shows recorded entries for that date.
        </li>
      </ul>
    </section>
  );
}
