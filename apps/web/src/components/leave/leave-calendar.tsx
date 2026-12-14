"use client";

import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { formatLongDate } from "@/lib/roster/calendar";
import { LeaveMonthView } from "./leave-month-view";
import { LeaveWeekView } from "./leave-week-view";
import { LeaveDayView } from "./leave-day-view";

export type LeaveViewMode = "month" | "week" | "day";

type LeaveCalendarProps = {
  mode: LeaveViewMode;
  month: string;
  anchorDate: string;
  today: string;
  leavesByDate: Map<string, LeaveRequest[]>;
  types: LeaveType[];
  onSelectDate: (date: string) => void;
  onSelectLeave: (leave: LeaveRequest) => void;
};

export function LeaveCalendar({
  mode,
  month,
  anchorDate,
  today,
  leavesByDate,
  types,
  onSelectDate,
  onSelectLeave,
}: LeaveCalendarProps) {
  if (mode === "week") {
    return (
      <LeaveWeekView
        anchorDate={anchorDate}
        leavesByDate={leavesByDate}
        types={types}
        today={today}
        onSelectDate={onSelectDate}
        onSelectLeave={onSelectLeave}
      />
    );
  }

  if (mode === "day") {
    return (
      <LeaveDayView
        // The heading inside the day view formats the same date.
        key={anchorDate}
        date={anchorDate}
        leaves={leavesByDate.get(anchorDate) ?? []}
        types={types}
        onSelectLeave={onSelectLeave}
      />
    );
  }

  return (
    <div>
      <p className="sr-only">
        Leave calendar for {month}, anchored on {formatLongDate(anchorDate)}.
      </p>
      <LeaveMonthView
        month={month}
        leavesByDate={leavesByDate}
        types={types}
        today={today}
        onSelectDate={onSelectDate}
        onSelectLeave={onSelectLeave}
      />
    </div>
  );
}
