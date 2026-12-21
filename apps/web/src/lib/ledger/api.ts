"use client";

import { apiRequestWithAuth } from "@/lib/api/client";
import type {
  DutyChange,
  DutyChangeKind,
  DutyChangeListResponse,
  DutyChangeStatus,
  ProposeDutyChangeBody,
} from "./types";

export type DutyChangeFilters = {
  month?: string;
  kind?: DutyChangeKind;
  status?: DutyChangeStatus;
  staffId?: string;
  detectSwaps?: boolean;
};

/** Lists ledger records, optionally narrowed and with detected swap patterns. */
export async function fetchDutyChanges(
  filters: DutyChangeFilters = {},
  signal?: AbortSignal,
): Promise<DutyChangeListResponse> {
  const params = new URLSearchParams();
  if (filters.month) params.set("month", filters.month);
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.status) params.set("status", filters.status);
  if (filters.staffId) params.set("staff_id", filters.staffId);
  if (filters.detectSwaps) params.set("detect_swaps", "true");
  const query = params.toString();
  return apiRequestWithAuth<DutyChangeListResponse>(
    `/api/duty-changes${query ? `?${query}` : ""}`,
    { signal },
  );
}

export async function fetchDutyChange(
  id: string,
  signal?: AbortSignal,
): Promise<DutyChange> {
  const body = await apiRequestWithAuth<{ change: DutyChange }>(
    `/api/duty-changes/${encodeURIComponent(id)}`,
    { signal },
  );
  return body.change;
}

export async function proposeDutyChange(
  body: ProposeDutyChangeBody,
): Promise<DutyChange> {
  const response = await apiRequestWithAuth<{ change: DutyChange }>(
    "/api/duty-changes",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  return response.change;
}

export async function approveDutyChange(
  id: string,
  reason?: string,
): Promise<DutyChange> {
  const response = await apiRequestWithAuth<{ change: DutyChange }>(
    `/api/duty-changes/${encodeURIComponent(id)}/approve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
  return response.change;
}

export async function rejectDutyChange(
  id: string,
  reason?: string,
): Promise<DutyChange> {
  const response = await apiRequestWithAuth<{ change: DutyChange }>(
    `/api/duty-changes/${encodeURIComponent(id)}/reject`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
  return response.change;
}

export async function cancelDutyChange(
  id: string,
  reason?: string,
): Promise<DutyChange> {
  const response = await apiRequestWithAuth<{ change: DutyChange }>(
    `/api/duty-changes/${encodeURIComponent(id)}/cancel`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reason ? { reason } : {}),
    },
  );
  return response.change;
}
