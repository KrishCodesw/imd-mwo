"use client";

import { MONTH_LABELS, parseIsoDate } from "@/lib/roster/calendar";
import { getWeekDays } from "@/lib/roster/mobile";
import styles from "./mobile-roster.module.css";

type MobileWeekStripProps = {
  selectedDate: string;
  today: string;
  entryCounts: Record<string, number>;
  onSelectDate: (date: string) => void;
  onShiftWeek: (amount: number) => void;
};

function shortMonth(date: string): string {
  const parts = parseIsoDate(date);
  return parts ? MONTH_LABELS[parts.monthIndex].slice(0, 3) : "";
}

function weekLabel(days: ReturnType<typeof getWeekDays>): string {
  if (days.length === 0) return "";

  const first = days[0];
  const last = days[days.length - 1];
  const firstParts = parseIsoDate(first.date);
  const lastParts = parseIsoDate(last.date);

  if (
    firstParts &&
    lastParts &&
    firstParts.monthIndex === lastParts.monthIndex &&
    firstParts.year === lastParts.year
  ) {
    return `${first.day}–${last.day} ${MONTH_LABELS[lastParts.monthIndex]}`;
  }

  return `${first.day} ${shortMonth(first.date)} – ${last.day} ${shortMonth(
    last.date,
  )}`;
}

export function MobileWeekStrip({
  selectedDate,
  today,
  entryCounts,
  onSelectDate,
  onShiftWeek,
}: MobileWeekStripProps) {
  const days = getWeekDays(selectedDate);

  return (
    <section aria-label="Week">
      <div className={styles.weekNav}>
        <button
          type="button"
          className={styles.navButton}
          aria-label="Previous week"
          onClick={() => onShiftWeek(-7)}
        >
          ‹
        </button>
        <span className={styles.weekNavLabel}>{weekLabel(days)}</span>
        <button
          type="button"
          className={styles.navButton}
          aria-label="Next week"
          onClick={() => onShiftWeek(7)}
        >
          ›
        </button>
      </div>

      <div className={styles.weekStrip}>
        {days.map((day) => {
          const selected = day.date === selectedDate;
          const count = entryCounts[day.date] ?? 0;

          return (
            <button
              type="button"
              key={day.date}
              className={`${styles.dayChip} ${
                selected ? styles.dayChipActive : ""
              } ${day.date === today ? styles.dayChipToday : ""}`}
              aria-pressed={selected}
              aria-current={day.date === today ? "date" : undefined}
              aria-label={`${day.weekday} ${day.day}${
                count > 0
                  ? `, ${count} recorded ${count === 1 ? "entry" : "entries"}`
                  : ""
              }`}
              onClick={() => onSelectDate(day.date)}
            >
              <span className={styles.weekday}>{day.weekday}</span>
              <span className={styles.dayNumber}>{day.day}</span>
              {count > 0 ? (
                <span className={styles.entryDot} aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
