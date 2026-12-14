"use client";

import { apiFetchWithAuth } from "@/lib/api/client";
import { saveBlob } from "@/lib/download";

/** Mirrors the workbook content type the API returns (SHEET-014). */
export const ROSTER_EXPORT_MIME =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function rosterExportFilename(month: string): string {
  return `duty-roster-${month}.xlsx`;
}

/**
 * Downloads the month's roster as an Excel workbook.
 *
 * The workbook mirrors the on-screen roster grid: one worksheet per duty
 * location, one row per staff member and one column per day. It is the roster
 * itself, so no leave marking is added.
 *
 * Returns the filename so callers can confirm what was saved.
 */
export async function downloadRosterExport(
  month: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await apiFetchWithAuth(
    `/api/rosters/${encodeURIComponent(month)}/export.xlsx`,
    { signal },
  );
  const blob = await response.blob();
  const filename = rosterExportFilename(month);
  saveBlob(blob, filename);
  return filename;
}
