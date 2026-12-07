"use client";

import type {
  CreateRosterEntryRequest,
  MonthlyRoster,
  UpdateRosterEntryRequest,
} from "./types";

/**
 * Base URL of the Fastify API. It must be provided through the
 * NEXT_PUBLIC_API_BASE_URL environment variable so the frontend and API can be
 * deployed independently. The repository does not document a local default, so
 * no fallback is hard-coded here.
 */

/**
 * Error thrown by the API client for non-2xx responses and missing
 * configuration. Carries the API error envelope when the server provides one.
 */
export class RosterApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details: Array<{ path: string; message: string }>;

  constructor(message: string, options: {
    code?: string;
    status?: number;
    details?: Array<{ path: string; message: string }>;
  } = {}) {
    super(message);
    this.name = "RosterApiError";
    this.code = options.code ?? "API_ERROR";
    this.status = options.status ?? 0;
    this.details = options.details ?? [];
  }
}

function parseJsonBody<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return Promise.resolve(null as unknown as T);
  }
  return response.json() as Promise<T>;
}

function buildApiError(response: Response): Promise<RosterApiError> {
  return parseJsonBody<{ error?: { code?: string; message?: string; details?: unknown } }>(response).then((body) => {
    const error = body?.error;
    return new RosterApiError(
      (error && error.message) || `Request failed with status ${response.status}`,
      {
        code: (error && error.code) || "API_ERROR",
        status: response.status,
        details: Array.isArray(error?.details) ? error.details : [],
      },
    );
  });
}

/**
 * Low-level request helper used by every API method. It centralises URL
 * building, non-2xx handling, the API error envelope and 204 handling so the
 * logic is not duplicated across components.
 */
async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!apiBaseUrl) {
    throw new RosterApiError(
      "The API base URL is not configured. Set NEXT_PUBLIC_API_BASE_URL.",
      { code: "NOT_CONFIGURED", status: 0 },
    );
  }

  const url = `${apiBaseUrl}${path}`;
  const controller = new AbortController();
  const signal = options.signal ?? controller.signal;

  let response: Response;
  try {
    response = await fetch(url, { ...options, signal });
  } catch (err) {
    throw new RosterApiError(
      err instanceof Error ? err.message : "Network request failed.",
      { code: "NETWORK_ERROR", status: 0 },
    );
  }

  // HTTP 204 has no body; do not attempt to parse JSON.
  if (response.status === 204) {
    return null as unknown as T;
  }

  if (!response.ok) {
    throw await buildApiError(response);
  }

  return parseJsonBody<T>(response);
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
  return request<MonthlyRoster>(`/api/rosters/${encodeURIComponent(month)}`, {
    signal,
  });
}

export function createRosterEntry(
  month: string,
  body: CreateRosterEntryRequest,
  signal?: AbortSignal,
): Promise<{ entry: unknown }> {
  return request<{ entry: unknown }>(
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
  return request<{ entry: unknown }>(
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
  return request<void>(
    `/api/rosters/${encodeURIComponent(month)}/entries/${encodeURIComponent(entryId)}`,
    { method: "DELETE", signal },
  );
}

export function fetchHealth(signal?: AbortSignal): Promise<{ status: string }> {
  return request<{ status: string }>("/health", { signal });
}

/** Creates an AbortController whose signal can be passed to API calls. */
export function createAbortController(): AbortController {
  return new AbortController();
}
