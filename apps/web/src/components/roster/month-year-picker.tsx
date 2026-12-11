"use client";

import { useId } from "react";
import { MONTH_LABELS } from "@/lib/roster/calendar";

type MonthYearPickerProps = {
  year: number;
  monthIndex: number;
  onChange: (year: number, monthIndex: number) => void;
};

export function MonthYearPicker({
  year,
  monthIndex,
  onChange,
}: MonthYearPickerProps) {
  const monthId = useId();
  const yearId = useId();
  const years = Array.from({ length: 5 }, (_, index) => year - 2 + index);

  function shiftMonth(amount: number) {
    const next = new Date(Date.UTC(year, monthIndex + amount, 1));
    onChange(next.getUTCFullYear(), next.getUTCMonth());
  }

  return (
    <div className="month-year-picker">
      <div className="control-field">
        <label htmlFor={monthId}>Month</label>
        <select
          id={monthId}
          value={monthIndex}
          onChange={(event) => onChange(year, Number(event.target.value))}
        >
          {MONTH_LABELS.map((label, index) => (
            <option key={label} value={index}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="control-field">
        <label htmlFor={yearId}>Year</label>
        <select
          id={yearId}
          value={year}
          onChange={(event) => onChange(Number(event.target.value), monthIndex)}
        >
          {years.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>

      <div className="month-stepper">
        <button
          type="button"
          className="icon-button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
        >
          ←
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
        >
          →
        </button>
      </div>
    </div>
  );
}
