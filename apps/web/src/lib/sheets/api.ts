"use client";

import { apiFetchWithAuth, apiRequestWithAuth } from "@/lib/api/client";
import type {
  AuditEvent,
  RosterSubmission,
  SheetDocument,
} from "./types";

/**
 * Generates a duty arrangement sheet for one month and stores it.
 *
 * This only records the generated document and an audit row: it never changes
 * the live roster. The admin stays the approver, so generating a sheet replaces
 * nothing.
 */
export async function generateSheet(
  month: string,
  signal?: AbortSignal,
): Promise<SheetDocument> {
  const body = await apiRequestWithAuth<{ sheet: SheetDocument }>(
    "/api/sheets/generate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month }),
      signal,
    },
  );
  return body.sheet;
}

export async function fetchSheet(
  sheetId: string,
  signal?: AbortSignal,
): Promise<SheetDocument> {
  const body = await apiRequestWithAuth<{ sheet: SheetDocument }>(
    `/api/sheets/${encodeURIComponent(sheetId)}`,
    { signal },
  );
  return body.sheet;
}

/**
 * Submits a roster month. An admin submission is the approval event
 * (CORE-003), so there is no second approver step.
 */
export async function submitRosterMonth(
  month: string,
  note?: string,
  signal?: AbortSignal,
): Promise<RosterSubmission> {
  const body = await apiRequestWithAuth<{ submission: RosterSubmission }>(
    `/api/rosters/${encodeURIComponent(month)}/submissions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(note ? { note } : {}),
      signal,
    },
  );
  return body.submission;
}

/** Reads the append-only audit history, optionally scoped to one month. */
export async function fetchAuditEvents(
  options: { month?: string; limit?: number; includeLeave?: boolean } = {},
  signal?: AbortSignal,
): Promise<AuditEvent[]> {
  const params = new URLSearchParams();
  if (options.month) params.set("month", options.month);
  if (options.limit) params.set("limit", String(options.limit));
  if (options.includeLeave === false) params.set("include_leave", "false");

  const query = params.toString();
  const body = await apiRequestWithAuth<{ events: AuditEvent[] }>(
    `/api/audit/events${query ? `?${query}` : ""}`,
    { signal },
  );
  return body.events;
}

/**
 * Fetches the printable HTML of a sheet and opens it in a new tab.
 *
 * The print route requires the bearer token, so a plain `window.open` to the
 * API URL would be rejected. The document is fetched with the token and then
 * handed to the browser as a local object URL; printing or saving as PDF is the
 * browser's own command (SHEET-014).
 */
export async function openPrintableSheet(sheetId: string): Promise<void> {
  const response = await apiFetchWithAuth(
    `/api/sheets/${encodeURIComponent(sheetId)}/print`,
  );
  const html = await response.text();
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const opened = window.open(url, "_blank", "noopener,noreferrer");
  if (!opened) {
    URL.revokeObjectURL(url);
    throw new Error("The print view was blocked by the browser. Allow pop-ups and try again.");
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
