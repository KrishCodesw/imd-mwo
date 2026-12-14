/**
 * Golden comparison for generated duty arrangement sheets (SHEET-012).
 *
 * The comparison separates two kinds of difference:
 *
 * - `hard`: a different duty, kind, designation, sheet date or a missing or
 *   unexpected row. These mean the generator and the source sheet disagree about
 *   who works what.
 * - `soft`: a different remark or leave type. The sample remarks such as
 *   "In place of N of 30-10-2026" and "Approved" are source artefacts that the
 *   system cannot reproduce until the cover ledger exists (Issue #10). They are
 *   reported, never silently dropped.
 */

import { sheetRowKey, type SheetRow } from "./sheet.js";

export type SheetDifferenceSeverity = "hard" | "soft";

export type SheetField =
  | "sheet_date"
  | "designation"
  | "duty"
  | "kind"
  | "leave_type"
  | "remark";

export type SheetDifference = {
  severity: SheetDifferenceSeverity;
  code: "ROW_MISSING" | "ROW_UNEXPECTED" | "FIELD_DIFFERS";
  key: string;
  field: SheetField | null;
  expected: string | null;
  actual: string | null;
};

export type SheetComparison = {
  /** True when there is no hard difference. Soft differences may still exist. */
  matches: boolean;
  hard: SheetDifference[];
  soft: SheetDifference[];
};

const HARD_FIELDS: Array<Exclude<SheetField, "sheet_date">> = ["designation", "duty", "kind"];
const SOFT_FIELDS: Array<Exclude<SheetField, "sheet_date">> = ["leave_type", "remark"];

export type CompareOptions = {
  /** Fields to ignore, for example `["sheet_date"]` when comparing across issue dates. */
  ignore?: SheetField[];
};

export function compareSheetRows(
  expected: SheetRow[],
  actual: SheetRow[],
  options: CompareOptions = {},
): SheetComparison {
  const ignored = new Set<SheetField>(options.ignore ?? []);
  const hard: SheetDifference[] = [];
  const soft: SheetDifference[] = [];

  const expectedByKey = new Map(expected.map((row) => [comparisonKey(row), row]));
  const actualByKey = new Map(actual.map((row) => [comparisonKey(row), row]));

  for (const [key, row] of expectedByKey) {
    const match = actualByKey.get(key);
    if (!match) {
      hard.push({
        severity: "hard",
        code: "ROW_MISSING",
        key,
        field: null,
        expected: row.duty,
        actual: null,
      });
      continue;
    }

    for (const field of HARD_FIELDS) {
      if (ignored.has(field)) continue;
      pushFieldDifference(hard, "hard", key, field, row[field], match[field]);
    }
    for (const field of SOFT_FIELDS) {
      if (ignored.has(field)) continue;
      pushFieldDifference(soft, "soft", key, field, row[field], match[field]);
    }
  }

  for (const [key, row] of actualByKey) {
    if (expectedByKey.has(key)) continue;
    hard.push({
      severity: "hard",
      code: "ROW_UNEXPECTED",
      key,
      field: null,
      expected: null,
      actual: row.duty,
    });
  }

  return { matches: hard.length === 0, hard, soft };
}

/**
 * One duty slot can appear in more than one issued sheet (SHEET-016), so the
 * comparison key keeps the sheet date.
 */
function comparisonKey(row: SheetRow): string {
  return row.sheet_date + "|" + sheetRowKey(row);
}

function pushFieldDifference(  target: SheetDifference[],
  severity: SheetDifferenceSeverity,
  key: string,
  field: SheetField,
  expected: string | null,
  actual: string | null,
) {
  if (expected === actual) return;
  target.push({
    severity,
    code: "FIELD_DIFFERS",
    key,
    field,
    expected,
    actual,
  });
}
