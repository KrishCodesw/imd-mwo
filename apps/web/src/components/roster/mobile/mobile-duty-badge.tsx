"use client";

import { dutyClass } from "@/lib/roster/duties";
import { isDutyCode } from "@/lib/roster/duty-options";
import styles from "./mobile-roster.module.css";

type MobileDutyBadgeProps = {
  code: string;
  staged?: boolean;
};

export function MobileDutyBadge({ code, staged = false }: MobileDutyBadgeProps) {
  const colorClass = isDutyCode(code)
    ? dutyClass(code)
    : "duty-code--unknown";

  return (
    <span
      className={`duty-code ${colorClass} ${styles.dutyBadge} ${
        staged ? "duty-code--staged" : ""
      }`}
    >
      {code}
    </span>
  );
}
