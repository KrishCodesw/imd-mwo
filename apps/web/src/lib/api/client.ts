"use client";

import {
  apiFetch,
  apiRequest,
  getApiBaseUrl,
  RosterApiError,
  type ApiRequestOptions,
} from "./request";
import { refreshSession } from "@/lib/auth/session";
import { getAccessToken } from "@/lib/auth/store";
import type {
  CreateRosterEntryRequest,
  MonthlyRoster,
  UpdateRosterEntryRequest,
} from "./types";
import type { LeaveBlock } from "@/lib/leave/types";
import type {
  AttendanceRecord,
  AttendanceStatus,
  UpsertAttendanceBody,
} from "@/lib/attendance/types";

export { RosterApiError };

/**
 * Sends an authenticated API request. When the access token has expired the
 * first 401 triggers one refresh and the request is retried with the new
 * token. A failed refresh clears the local session so `RequireAuth` can send
 * the browser back to the login screen.
 */
async function withAuthRetry<T>(
  run: (token: string | null) => Promise<T>,
): Promise<T> {
  try {
    return await run(getAccessToken());
  } catch (err) {
    if (!(err instanceof RosterApiError) || err.status !== 401) {
      throw err;
    }

    const session = await refreshSession();
    if (!session) throw err;

    return run(session.access_token);
  }
}

/** Authenticated JSON request with one refresh-and-retry on 401. */
export function apiRequestWithAuth<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return withAuthRetry((token) => apiRequest<T>(path, { ...options, token }));
}

/**
 * Authenticated request that returns the raw response. Used for downloads and
 * printable HTML, where the body is not JSON.
 */
export function apiFetchWithAuth(
  path: string,
  options: ApiRequestOptions = {},
): Promise<Response> {
  return withAuthRetry((token) => apiFetch(path, { ...options, token }));
}

/**
 * Abortable monthly roster fetch. Returns the parsed MonthlyRoster.
 * Callers pass an AbortController signal so stale requests are cancelled when
 * the selected month changes.
 */
export function fetchMonthlyRoster(
  month: string,
  signal?: AbortSignal,
): Promise<MonthlyRoster> {
  return apiRequestWithAuth<MonthlyRoster>(
    `/api/rosters/${encodeURIComponent(month)}`,
    { signal },
  );
}

export function createRosterEntry(
  month: string,
  body: CreateRosterEntryRequest,
  signal?: AbortSignal,
): Promise<{ entry: unknown }> {
  return apiRequestWithAuth<{ entry: unknown }>(
    `/api/rosters/${encodeURIComponent(month)}/entries`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
  );
}

export function updateRosterEntry(
  month: string,
  entryId: string,
  body: UpdateRosterEntryRequest,
  signal?: AbortSignal,
): Promise<{ entry: unknown }> {
  return apiRequestWithAuth<{ entry: unknown }>(
    `/api/rosters/${encodeURIComponent(month)}/entries/${encodeURIComponent(entryId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
  );
}

export function deleteRosterEntry(
  month: string,
  entryId: string,
  signal?: AbortSignal,
): Promise<void> {
  return apiRequestWithAuth<void>(
    `/api/rosters/${encodeURIComponent(month)}/entries/${encodeURIComponent(entryId)}`,
    { method: "DELETE", signal },
  );
}

export function fetchHealth(signal?: AbortSignal): Promise<{ status: string }> {
  return apiRequest<{ status: string }>("/health", { token: null, signal });
}

/**
 * Approved leave blocks for a month. The API records one date per block, so a
 * multi-day leave request will appear as several blocks once the backend
 * supports date ranges.
 */
export function fetchLeaveBlocks(
  month: string,
  signal?: AbortSignal,
): Promise<LeaveBlock[]> {
  return apiRequestWithAuth<{ blocks: LeaveBlock[] }>(
    `/api/leave/blocks?month=${encodeURIComponent(month)}`,
    { signal },
  ).then((body) => body.blocks);
}

/** Recorded attendance for a month. Days with no record are NOT_RECORDED. */
export function fetchAttendance(
  month: string,
  signal?: AbortSignal,
): Promise<AttendanceRecord[]> {
  return apiRequestWithAuth<{ month: string; records: AttendanceRecord[] }>(
    `/api/attendance?month=${encodeURIComponent(month)}`,
    { signal },
  ).then((body) => body.records);
}

/** Configurable attendance status catalog. */
export function fetchAttendanceStatuses(
  signal?: AbortSignal,
): Promise<AttendanceStatus[]> {
  return apiRequestWithAuth<{ statuses: AttendanceStatus[] }>(
    "/api/attendance/statuses",
    { signal },
  ).then((body) => body.statuses);
}

/** Record or correct attendance for one staff member and date. */
export function saveAttendance(
  body: UpsertAttendanceBody,
  signal?: AbortSignal,
): Promise<AttendanceRecord> {
  return apiRequestWithAuth<{ record: AttendanceRecord }>("/api/attendance", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  }).then((response) => response.record);
}

/** Clear a record back to NOT_RECORDED. */
export function clearAttendance(
  staffId: string,
  date: string,
  signal?: AbortSignal,
): Promise<void> {
  return apiRequestWithAuth<void>(
    `/api/attendance/${encodeURIComponent(staffId)}/${encodeURIComponent(date)}`,
    { method: "DELETE", signal },
  );
}

/** Creates an AbortController whose signal can be passed to API calls. */
export function createAbortController(): AbortController {
  return new AbortController();
}

/** Exposed for diagnostics and configuration errors. */
export { getApiBaseUrl };
export type { ApiRequestOptions };
