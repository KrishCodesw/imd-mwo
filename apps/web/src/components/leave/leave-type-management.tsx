"use client";

import { useEffect, useState } from "react";
import { createLeaveType, deleteLeaveType, fetchLeaveTypes, updateLeaveType } from "@/lib/leave/api";
import type { LeaveType } from "@/lib/leave/types";

export function LeaveTypeManagement() {
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const loadTypes = async () => {
    try {
      const loaded = await fetchLeaveTypes();
      setTypes(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load leave types.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaveTypes().then((loaded) => {
      setTypes(loaded);
      setLoading(false);
    }).catch((err) => {
      setError(err instanceof Error ? err.message : "Failed to load leave types.");
      setLoading(false);
    });
  }, []);

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const code = form.get("code") as string;
    const label = form.get("label") as string;
    const isSample = form.get("isSample") === "true";
    try {
      await createLeaveType({ code, label, isSample });
      await loadTypes();
      (e.currentTarget as HTMLFormElement).reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create leave type.");
    }
  };

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingId) return;
    const form = new FormData(e.currentTarget);
    try {
      await updateLeaveType(editingId, {
        label: form.get("label") as string || undefined,
        isSample: form.get("isSample") === "true" || undefined,
        active: form.get("active") === "true" || undefined,
      });
      setEditingId(null);
      await loadTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update leave type.");
    }
  };

  const handleDelete = async (code: string) => {
    if (!confirm(`Delete leave type "${code}"?`)) return;
    try {
      await deleteLeaveType(code);
      await loadTypes();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete leave type.");
    }
  };

  const startEdit = (type: LeaveType) => {
    setEditingId(type.code);
  };

  const cancelEdit = () => {
    setEditingId(null);
  };

  if (loading) {
    return <div className="p-4">Loading leave types...</div>;
  }

  if (error) {
    return (
      <div className="p-4 text-red-600">
        {error}
        <button onClick={() => { setError(null); loadTypes(); }} className="mt-2 text-sm underline">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="p-6">
      <h2 className="text-xl font-semibold mb-4">Leave Types</h2>

      <div className="mb-6 bg-white p-4 rounded-lg border border-gray-200">
        <h3 className="text-sm font-semibold mb-3">Add Leave Type</h3>
        <form onSubmit={handleCreate} className="flex flex-wrap gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Code</label>
            <input name="code" type="text" required minLength={1} className="w-32 border rounded px-2 py-1" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Label</label>
            <input name="label" type="text" required minLength={1} className="w-48 border rounded px-2 py-1" />
          </div>
          <div className="flex items-center gap-2">
            <input name="isSample" type="checkbox" />
            <label className="text-xs font-medium text-gray-600">Sample</label>
          </div>
          <div className="flex items-center gap-2">
            <input name="active" type="checkbox" />
            <label className="text-xs font-medium text-gray-600">Active</label>
          </div>
          <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700">
            Add
          </button>
        </form>
      </div>

      <div className="bg-white rounded-lg border border-gray-200">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="px-4 py-2 text-xs font-medium text-gray-600">Code</th>
              <th className="px-4 py-2 text-xs font-medium text-gray-600">Label</th>
              <th className="px-4 py-2 text-xs font-medium text-gray-600">Sample</th>
              <th className="px-4 py-2 text-xs font-medium text-gray-600">Active</th>
              <th className="px-4 py-2 text-xs font-medium text-gray-600 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {types.map((type) => (
              <tr key={type.code} className="hover:bg-gray-50">
                <td className="px-4 py-3 font-mono text-sm">{type.code}</td>
                <td className="px-4 py-3 text-sm">{type.label}</td>
                <td className="px-4 py-3 text-sm">{type.isSample ? "Yes" : "No"}</td>
                <td className="px-4 py-3 text-sm">{type.active ? "Yes" : "No"}</td>
                <td className="px-4 py-3 text-right">
                  {editingId === type.code ? (
                    <form onSubmit={handleUpdate} className="flex gap-2">
                      <input name="label" defaultValue={type.label} className="w-32 border rounded px-2 py-1" />
                      <label className="text-xs font-medium text-gray-600">
                        <input name="isSample" type="checkbox" defaultChecked={type.isSample} /> Sample
                      </label>
                      <label className="text-xs font-medium text-gray-600">
                        <input name="active" type="checkbox" defaultChecked={type.active} /> Active
                      </label>
                      <button type="submit" className="text-xs bg-green-600 text-white px-2 py-1 rounded hover:bg-green-700">
                        Save
                      </button>
                      <button type="button" onClick={cancelEdit} className="text-xs text-gray-600 underline">
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        onClick={() => startEdit(type)}
                        className="text-xs text-blue-600 underline hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(type.code)}
                        className="text-xs text-red-600 underline hover:underline ml-2"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
