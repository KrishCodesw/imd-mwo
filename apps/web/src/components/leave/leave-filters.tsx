"use client";

import type { LeaveType } from "@/lib/leave/types";
import { LEAVE_STATUS_FILTER_OPTIONS } from "@/lib/leave/status";
import styles from "./leave-calendar.module.css";

type LeaveFiltersProps = {
  types: LeaveType[];
  typeValue: string;
  statusValue: string;
  onTypeChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  resultCount: number;
};

export function LeaveFilters({
  types,
  typeValue,
  statusValue,
  onTypeChange,
  onStatusChange,
  resultCount,
}: LeaveFiltersProps) {
  return (
    <div className={styles.filters} role="group" aria-label="Leave filters">
      <label className={styles.filterField}>
        <span>Leave type</span>
        <select value={typeValue} onChange={(event) => onTypeChange(event.target.value)}>
          <option value="all">All leave types</option>
          {types.map((type) => (
            <option key={type.code} value={type.code}>
              {type.label}
            </option>
          ))}
        </select>
      </label>

      <label className={styles.filterField}>
        <span>Status</span>
        <select
          value={statusValue}
          onChange={(event) => onStatusChange(event.target.value)}
        >
          {LEAVE_STATUS_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <p className={styles.filterCount} aria-live="polite">
        {resultCount} {resultCount === 1 ? "request" : "requests"}
      </p>
    </div>
  );
}
