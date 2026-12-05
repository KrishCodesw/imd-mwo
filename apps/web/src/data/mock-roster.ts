import { MOCK_OFFICIALS } from "@/data/mock-officials";
import { daysInMonth, toIsoDate } from "@/lib/roster/calendar";
import type {
  DailyDutyGroups,
  DutyCode,
  MonthRoster,
  ShiftCode,
} from "@/types/roster";

/**
 * This repeating sequence is visual placeholder data only. It is not an MWO
 * roster cycle, a confirmed duty rule or a real staff-batch relationship.
 */
const ILLUSTRATIVE_SEQUENCE: DutyCode[] = [
  "M",
  "M",
  "E",
  "E",
  "N",
  "N",
  "M/N",
  "-",
  "OFF",
];

const BATCH_OFFSETS: Record<string, number> = {
  "batch-1": 0,
  "batch-2": 2,
  "batch-3": 4,
};

export function buildMockMonthRoster(
  batchId: string,
  year: number,
  monthIndex: number,
): MonthRoster {
  const roster: MonthRoster = {};
  const officials = MOCK_OFFICIALS.filter(
    (official) => official.batchId === batchId,
  );
  const batchOffset = BATCH_OFFSETS[batchId] ?? 0;
  const totalDays = daysInMonth(year, monthIndex);

  officials.forEach((official, officialIndex) => {
    const row: Record<string, DutyCode> = {};

    for (let day = 1; day <= totalDays; day += 1) {
      const sequenceIndex =
        (day - 1 + officialIndex + batchOffset) % ILLUSTRATIVE_SEQUENCE.length;

      row[toIsoDate(year, monthIndex, day)] =
        ILLUSTRATIVE_SEQUENCE[sequenceIndex];
    }

    roster[official.id] = row;
  });

  return roster;
}

export function buildDailyDutyGroups(
  roster: MonthRoster,
  date: string,
  batchId: string,
): DailyDutyGroups {
  const groups: DailyDutyGroups = { M: [], E: [], N: [] };
  const shifts: ShiftCode[] = ["M", "E", "N"];

  for (const official of MOCK_OFFICIALS) {
    if (official.batchId !== batchId) continue;

    const duty = roster[official.id]?.[date];
    if (duty === "M" || duty === "E" || duty === "N") {
      groups[duty].push(official);
    }
  }

  for (const shift of shifts) {
    groups[shift].sort((left, right) => left.name.localeCompare(right.name));
  }

  return groups;
}
