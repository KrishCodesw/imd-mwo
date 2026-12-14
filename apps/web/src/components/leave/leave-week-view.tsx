"use client";

import { getLeaveWeekDays } from "@/lib/leave/calendar";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { LeaveEventChip } from "./leave-event-chip";
import styles from "./leave-calendar.module.css";

type LeaveWeekViewProps = {
  anchorDate: string;
  leavesByDate: Map<string, LeaveRequest[]>;
  types: LeaveType[];
  today: string;
  onSelectDate: (date: string) => void;
  onSelectLeave: (leave: LeaveRequest) => void;
};

export function LeaveWeekView({
  anchorDate,
  leavesByDate,
  types,
  today,
  onSelectDate,
  onSelectLeave,
}: LeaveWeekViewProps) {
  const days = getLeaveWeekDays(anchorDate);

  return (
    <div className={styles.weekGrid}>
      {days.map((day) => {
        const dayLeaves = leavesByDate.get(day.date) ?? [];
        const isToday = day.date === today;

        return (
          <section
            key={day.date}
            className={`${styles.weekColumn} ${
              day.isWeekend ? styles.weekColumnWeekend : ""
            }`}
            aria-label={`${day.weekday} ${day.day}, ${dayLeaves.length} ${
              dayLeaves.length === 1 ? "request" : "requests"
            }`}
          >
            <button
              type="button"
              className={`${styles.weekHeader} ${
                isToday ? styles.weekHeaderToday : ""
              }`}
              aria-current={isToday ? "date" : undefined}
              onClick={() => onSelectDate(day.date)}
            >
              <span className={styles.weekHeaderName}>{day.weekday}</span>
              <span className={styles.weekHeaderDay}>{day.day}</span>
              {isToday ? <span className={styles.todayTag}>Today</span> : null}
            </button>

            <div className={styles.weekCards}>
              {dayLeaves.length === 0 ? (
                <p className={styles.weekEmpty}>No approved or pending leave</p>
              ) : (
                dayLeaves.map((leave) => (
                  <LeaveEventChip
                    key={leave.id}
                    leave={leave}
                    types={types}
                    onSelect={onSelectLeave}
                  />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
