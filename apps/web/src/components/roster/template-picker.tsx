"use client";

import { useState } from "react";
import type { RosterStaff } from "@/lib/roster/adapter";
import type { RosterLocation } from "@/lib/api/types";

type Template = {
  id: string;
  label: string;
  duty: string;
  location: RosterLocation;
};

const TEMPLATES: Template[] = [
  { id: "weekend-off", label: "Weekend OFF", duty: "OFF", location: "MWO" },
  { id: "night", label: "Night rotation", duty: "N", location: "MWO" },
  { id: "morning", label: "Morning shift", duty: "M", location: "MWO" },
  { id: "evening", label: "Evening shift", duty: "E", location: "MWO" },
  { id: "juhu-off", label: "Juhu OFF", duty: "OFF", location: "Juhu" },
];

type TemplatePickerProps = {
  staff: RosterStaff[];
  selectedStaffId: string | null;
  setSelectedStaffId: (id: string | null) => void;
  onApplyTemplate: (
    staffId: string,
    date: string,
    location: RosterLocation,
    duty: string,
  ) => void;
  selectedDate: string;
};

export function TemplatePicker({
  staff,
  selectedStaffId,
  setSelectedStaffId,
  onApplyTemplate,
  selectedDate,
}: TemplatePickerProps) {
  const [open, setOpen] = useState(false);

  const staffMember = staff.find((s) => s.staffId === selectedStaffId);

  return (
    <div className="template-picker">
      <button
        type="button"
        className="template-button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        Apply template
      </button>

      {open && (
        <div className="template-list">
          <div className="template-list-header">
            <label htmlFor="template-staff">Staff</label>
            <select
              id="template-staff"
              value={selectedStaffId ?? ""}
              onChange={(event) =>
                setSelectedStaffId(event.target.value || null)
              }
              disabled={!staffMember}
            >
              <option value="">Select staff</option>
              {staff.map((s) => (
                <option key={s.staffId} value={s.staffId}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <ul className="template-options">
            {TEMPLATES.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  className="template-option"
                  disabled={!staffMember}
                  onClick={() => {
                    if (!staffMember) return;
                    onApplyTemplate(
                      staffMember.staffId,
                      selectedDate,
                      template.location,
                      template.duty,
                    );
                    setOpen(false);
                    setSelectedStaffId(null);
                  }}
                >
                  {template.label} · {template.duty}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
