"use client";

import { useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import type {
  AttendanceRecord,
  AttendanceStatus,
} from "@/lib/attendance/types";
import { AttendanceBadge } from "./attendance-badge";

type AttendanceControlProps = {
  staffId: string;
  staffName: string;
  date: string;
  record: AttendanceRecord | null;
  statuses: AttendanceStatus[];
  canWrite: boolean;
  onSave: (input: {
    staff_id: string;
    date: string;
    status: string;
    remark?: string;
  }) => Promise<AttendanceRecord>;
  onClear: (staffId: string, date: string) => Promise<void>;
};

export function AttendanceControl({
  staffId,
  staffName,
  date,
  record,
  statuses,
  canWrite,
  onSave,
  onClear,
}: AttendanceControlProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canEdit = canWrite && statuses.length > 0;

  if (!record && !canEdit) return null;

  function openEditor() {
    setSelected(record?.status ?? statuses[0]?.code ?? "");
    setRemark(record?.remark ?? "");
    setError(null);
    setOpen(true);
  }

  async function handleSave() {
    if (!selected) {
      setError("Choose an attendance status.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        staff_id: staffId,
        date,
        status: selected,
        remark: remark.trim() ? remark.trim() : undefined,
      });
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save attendance.");
    } finally {
      setSaving(false);
    }
  }

  async function handleClear() {
    setSaving(true);
    setError(null);
    try {
      await onClear(staffId, date);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear attendance.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <span className="attendance-control">
      {record ? (
        canEdit ? (
          <button
            type="button"
            className="attendance-badge-button"
            aria-label={`Edit attendance for ${staffName} on ${date}: ${record.status_label}`}
            onClick={openEditor}
          >
            <AttendanceBadge record={record} />
          </button>
        ) : (
          <AttendanceBadge record={record} />
        )
      ) : (
        <button
          type="button"
          className="attendance-add-button"
          aria-label={`Record attendance for ${staffName} on ${date}`}
          onClick={openEditor}
        >
          + Attendance
        </button>
      )}

      {open ? (
        <Drawer
          title={record ? "Edit attendance" : "Record attendance"}
          subtitle={`${staffName} · ${date}`}
          onClose={() => {
            if (!saving) setOpen(false);
          }}
          footer={
            <>
              {record ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    void handleClear();
                  }}
                  disabled={saving}
                >
                  Clear record
                </button>
              ) : null}
              <button
                type="button"
                className="secondary-button"
                onClick={() => setOpen(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  void handleSave();
                }}
                disabled={saving || !selected}
              >
                {saving ? "Saving…" : "Save attendance"}
              </button>
            </>
          }
        >
          <fieldset className="attendance-fieldset">
            <legend className="attendance-legend">Status</legend>
            <div className="attendance-status-options">
              {statuses.map((status) => (
                <label className="attendance-status-option" key={status.code}>
                  <input
                    type="radio"
                    name="attendance-status"
                    value={status.code}
                    checked={selected === status.code}
                    onChange={() => setSelected(status.code)}
                    disabled={saving}
                  />
                  <span>{status.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="attendance-field">
            <span>Remark (optional)</span>
            <textarea
              rows={3}
              value={remark}
              maxLength={1000}
              onChange={(event) => setRemark(event.target.value)}
              disabled={saving}
            />
          </label>

          <p className="attendance-hint">
            Attendance is saved immediately and does not change the duty roster
            or leave records.
          </p>

          {error ? (
            <p className="attendance-error" role="alert">
              {error}
            </p>
          ) : null}
        </Drawer>
      ) : null}
    </span>
  );
}
