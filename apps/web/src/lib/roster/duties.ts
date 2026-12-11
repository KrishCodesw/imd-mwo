import type { DutyCode, ShiftCode } from "@/types/roster";

export const SHIFT_LABELS: Record<ShiftCode, string> = {
  M: "Morning",
  E: "Evening",
  N: "Night",
};

export const DUTY_LEGEND: Array<{ code: DutyCode; label: string }> = [
  { code: "M", label: "Morning" },
  { code: "E", label: "Evening" },
  { code: "N", label: "Night" },
  { code: "M/N", label: "Code as written" },
  { code: "-", label: "Dash code" },
  { code: "OFF", label: "Off code" },
  { code: "MJ", label: "MJ" },
  { code: "EJ", label: "EJ" },
  { code: "D1", label: "D1" },
];

const DUTY_CLASS: Record<DutyCode, string> = {
  M: "duty-code--m",
  E: "duty-code--e",
  N: "duty-code--n",
  "M/N": "duty-code--mn",
  "-": "duty-code--dash",
  OFF: "duty-code--off",
  MJ: "duty-code--special",
  EJ: "duty-code--special",
  D1: "duty-code--special",
};

export function dutyClass(code: DutyCode) {
  return DUTY_CLASS[code];
}
