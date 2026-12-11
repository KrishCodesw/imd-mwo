export const DUTY_CODES = ["M", "E", "N", "M/N", "-", "OFF", "MJ", "EJ", "D1"] as const;

export type DutyCode = (typeof DUTY_CODES)[number];

export type ShiftCode = "M" | "E" | "N";

export type MockBatch = {
  id: string;
  number: string;
  label: string;
};

export type MockOfficial = {
  id: string;
  name: string;
  designation: string;
  batchId: string;
};

/** Staff id -> ISO date -> duty code. */
export type MonthRoster = Record<string, Record<string, DutyCode>>;

export type DailyDutyGroups = Record<ShiftCode, MockOfficial[]>;
