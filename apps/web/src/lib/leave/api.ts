"use client";

import { apiRequestWithAuth } from "@/lib/api/client";
import type {
  CreateLeaveRequestBody,
  LeaveBalance,
  LeaveBalanceResponse,
  LeaveBlock,
  LeaveRequest,
  LeaveType,
} from "./types";

function monthQuery(month: string): string {
  return `month=${encodeURIComponent(month)}`;
}

export async function fetchLeaveTypes(
  signal?: AbortSignal,
): Promise<LeaveType[]> {
  const body = await apiRequestWithAuth<{ types: LeaveType[] }>(
    "/api/leave/types",
    { signal },
  );
  return body.types;
}

/** Lists leave requests for one month. Non-admins only receive their own. */
export async function fetchLeaveForMonth(
  month: string,
  signal?: AbortSignal,
): Promise<LeaveRequest[]> {
  const body = await apiRequestWithAuth<{ leaves: LeaveRequest[] }>(
    `/api/leave?${monthQuery(month)}`,
    { signal },
  );
  return body.leaves;
}

/**
 * Lists leave requests without a month filter. Pass `staffId` to scope an
 * admin account to its own linked staff record.
 */
export async function fetchLeaveRequests(
  options: { staffId?: string } = {},
  signal?: AbortSignal,
): Promise<LeaveRequest[]> {
  const query = options.staffId
    ? `?staffId=${encodeURIComponent(options.staffId)}`
    : "";
  const body = await apiRequestWithAuth<{ leaves: LeaveRequest[] }>(
    `/api/leave${query}`,
    { signal },
  );
  return body.leaves;
}

export async function createLeaveRequest(
  body: CreateLeaveRequestBody,
): Promise<LeaveRequest> {
  const response = await apiRequestWithAuth<{ leave: LeaveRequest }>(
    "/api/leave",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  return response.leave;
}

export async function createLeaveType(
  body: { code: string; label: string; isSample?: boolean; active?: boolean },
): Promise<LeaveType> {
  const response = await apiRequestWithAuth<{ leaveType: LeaveType }>(
    "/api/leave/types",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  return response.leaveType;
}

export async function updateLeaveType(
  code: string,
  body: { label?: string; isSample?: boolean; active?: boolean },
): Promise<LeaveType> {
  const response = await apiRequestWithAuth<{ leaveType: LeaveType }>(
    `/api/leave/types/${encodeURIComponent(code)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  return response.leaveType;
}

export async function deleteLeaveType(code: string): Promise<void> {
  await apiRequestWithAuth<null>(
    `/api/leave/types/${encodeURIComponent(code)}`,
    { method: "DELETE" },
  );
}

export async function submitLeaveRequest(id: string): Promise<LeaveRequest> {
  const response = await apiRequestWithAuth<{ leave: LeaveRequest }>(
    `/api/leave/${encodeURIComponent(id)}/submit`,
    { method: "POST" },
  );
  return response.leave;
}

export async function approveLeaveRequest(id: string): Promise<LeaveRequest> {
  const response = await apiRequestWithAuth<{ leave: LeaveRequest }>(
    `/api/leave/${encodeURIComponent(id)}/approve`,
    { method: "POST" },
  );
  return response.leave;
}

/**
 * The current API does not accept a rejection reason body, so none is sent.
 * The UI must not collect one until the API and contract support it.
 */
export async function rejectLeaveRequest(id: string): Promise<LeaveRequest> {
  const response = await apiRequestWithAuth<{ leave: LeaveRequest }>(
    `/api/leave/${encodeURIComponent(id)}/reject`,
    { method: "POST" },
  );
  return response.leave;
}

export async function cancelLeaveRequest(id: string): Promise<LeaveRequest> {
  const response = await apiRequestWithAuth<{ leave: LeaveRequest }>(
    `/api/leave/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
  );
  return response.leave;
}

export async function fetchStaff(
  options: { active?: boolean } = {},
): Promise<{ id: string; name: string; designation: string; groupName: string; active: boolean }[]> {
  const query = options.active !== undefined ? `?active=${options.active}` : "";
  const body = await apiRequestWithAuth<{ staff: { id: string; name: string; designation: string; groupName: string; active: boolean }[] }>(
    `/api/staff${query}`,
  );
  return body.staff;
}

export async function fetchLeaveBlocks(
  month: string,
  signal?: AbortSignal,
): Promise<LeaveBlock[]> {
  const body = await apiRequestWithAuth<{ blocks: LeaveBlock[] }>(
    `/api/leave/blocks?${monthQuery(month)}`,
    { signal },
  );
  return body.blocks;
}

/** Fetch read-only leave balances for a staff member. */
export async function fetchLeaveBalance(
  options: { staffId?: string; year?: number; leaveType?: string } = {},
  signal?: AbortSignal,
): Promise<LeaveBalanceResponse> {
  const params = new URLSearchParams();
  if (options.staffId) params.set("staffId", options.staffId);
  if (options.year !== undefined) params.set("year", String(options.year));
  if (options.leaveType) params.set("leaveType", options.leaveType);
  const query = params.toString() ? `?${params.toString()}` : "";
  const body = await apiRequestWithAuth<LeaveBalanceResponse>(
    `/api/leave/balance${query}`,
    { signal },
  );
  return body;
}
