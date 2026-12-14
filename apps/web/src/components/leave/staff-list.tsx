"use client";

import { useEffect, useState } from "react";
import { fetchStaff } from "@/lib/leave/api";

export function StaffList() {
  const [staff, setStaff] = useState<Array<{
    id: string;
    name: string;
    designation: string;
    groupName: string;
    active: boolean;
  }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    fetchStaff({ active: true })
      .then(setStaff)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load staff."))
      .finally(() => setLoading(false));
  }, []);

  const filtered = staff.filter((s) =>
    s.name.toLowerCase().includes(filter.toLowerCase()) ||
    s.designation.toLowerCase().includes(filter.toLowerCase()) ||
    s.groupName.toLowerCase().includes(filter.toLowerCase())
  );

  if (loading) {
    return <div className="p-4">Loading staff...</div>;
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
      <h2 className="text-xl font-semibold mb-4">Staff Directory</h2>
      <div className="mb-4">
        <input
          type="text"
          placeholder="Filter by name, designation, or group"
          className="border rounded px-3 py-2 text-sm w-96"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 border-b">
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Name</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Designation</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Group</th>
              <th className="px-4 py-3 text-left text-xs font-semibold text-gray-600">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map((person) => (
              <tr key={person.id} className="hover:bg-gray-50">
                <td className="px-4 py-3 text-sm font-medium">{person.name}</td>
                <td className="px-4 py-3 text-sm">{person.designation}</td>
                <td className="px-4 py-3 text-sm">{person.groupName}</td>
                <td className="px-4 py-3 text-sm">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                      person.active
                        ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {person.active ? "Active" : "Inactive"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (
        <div className="mt-4 text-center text-gray-500 text-sm">No staff found.</div>
      )}
    </div>
  );
}
