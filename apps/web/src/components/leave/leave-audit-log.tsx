"use client";

import { useEffect, useState } from "react";
import { fetchLeaveRequests } from "@/lib/leave/api";
import type { LeaveRequest } from "@/lib/leave/types";
import {
  leaveStatusIcon,
  leaveStatusLabel,
  leaveStatusTone,
  leaveTypeLabel,
} from "@/lib/leave/status";
import { formatLongDate } from "@/lib/roster/calendar";

export function LeaveAuditLog() {
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState("all");

  useEffect(() => {
    fetchLeaveRequests()
      .then((loaded) => {
        setLeaves(loaded.sort((a, b) => a.applied_at.localeCompare(b.applied_at)));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load leave history."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = leaves.filter((l) => filterStatus === "all" || l.status === filterStatus);

  const statusOptions: { value: string; label: string }[] = [
    { value: "all", label: "All statuses" },
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "cancelled", label: "Cancelled" },
  ];

  if (loading) {
    return <div className="p-4">Loading leave history...</div>;
  }

  if (error) {
    return (
      <div className="p-4 text-red-600">
        {error}
        <button onClick={() => window.location.reload()} className="mt-2 text-sm underline">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold mb-4">Leave Decision Audit Log</h2>
      <div className="flex flex-wrap gap-4 mb-4">
        {statusOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setFilterStatus(opt.value)}
            className={`px-3 py-1 rounded text-xs border ${
              filterStatus === opt.value
                ? "bg-blue-600 text-white border-blue-600"
                : "bg-gray-100 text-gray-700 border-gray-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 border-b">
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Date</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Staff</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Type</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Status</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Decision</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Approved By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map((leave) => (
              <tr key={leave.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-mono">
                  {formatLongDate(leave.date)}
                </td>
                <td className="px-4 py-3 text-sm">{leave.staff_name}</td>
                <td className="px-4 py-3 text-sm">{leaveTypeLabel(leave.type, [])}</td>
                <td className="px-4 py-3 text-sm">
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                    leaveStatusTone(leave.status) === "approved"
                      ? "bg-green-100 text-green-700"
                      : leaveStatusTone(leave.status) === "rejected"
                        ? "bg-red-100 text-red-700"
                        : leaveStatusTone(leave.status) === "pending"
                          ? "bg-yellow-100 text-yellow-700"
                          : leaveStatusTone(leave.status) === "cancelled"
                            ? "bg-gray-100 text-gray-700"
                            : "bg-blue-100 text-blue-700"
                    }`}
                  >
                    {leaveStatusIcon(leave.status)} {leaveStatusLabel(leave.status)}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm">
                  {leave.decision_reason || "—"}
                </td>
                <td className="px-4 py-3 text-sm">
                  {leave.decided_by || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (
        <div className="mt-4 text-center text-gray-500 text-sm">No leave requests found.</div>
      )}
    </div>
  );
}
