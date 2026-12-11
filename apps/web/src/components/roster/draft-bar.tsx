"use client";

import { useCallback } from "react";
import type { DraftAction } from "@/lib/roster/draft";
import type { RosterEntryView, RosterStaff } from "@/lib/roster/adapter";

type DraftBarProps = {
  open: boolean;
  actions: DraftAction[];
  staff: RosterStaff[];
  entries: RosterEntryView[];
  count: number;
  onSubmit: () => void;
  onDiscardAll: () => void;
  onRemoveAction: (identity: string) => void;
  submitting: boolean;
  success: boolean;
  onClose: () => void;
};

function actionLabel(
  action: DraftAction,
  staff: RosterStaff[],
  entries: RosterEntryView[],
): string {
  const staffName = (id: string) => {
    const member = staff.find((person) => person.staffId === id);
    return member ? member.name : id;
  };

  if (action.type === "create") {
    return (
      "Add " +
      action.duty +
      " for " +
      staffName(action.staffId) +
      " on " +
      action.date +
      " at " +
      action.location
    );
  }

  const entry = entries.find((item) => item.entryId === action.entryId);
  if (action.type === "update") {
    return entry
      ? "Change " +
          staffName(entry.staffId) +
          "'s " +
          entry.duty +
          " on " +
          entry.date +
          " at " +
          entry.location +
          " to " +
          action.duty
      : "Change entry " + action.entryId + " to " + action.duty;
  }

  return entry
    ? "Remove " +
        entry.duty +
        " for " +
        staffName(entry.staffId) +
        " on " +
        entry.date +
        " at " +
        entry.location
    : "Remove entry " + action.entryId;
}

export function DraftBar({
  open,
  actions,
  staff,
  entries,
  count,
  onSubmit,
  onDiscardAll,
  onRemoveAction,
  submitting,
  success,
  onClose,
}: DraftBarProps) {
  const handleSubmit = useCallback(() => {
    onSubmit();
  }, [onSubmit]);

  const handleDiscard = useCallback(() => {
    onDiscardAll();
  }, [onDiscardAll]);

  if (!open) return null;

  return (
    <aside className="draft-bar">
      <div className="draft-bar-header">
        <h2 className="draft-bar-title">Pending changes</h2>
        <button type="button" className="draft-bar-close" onClick={onClose}>
          ✕
        </button>
      </div>

      <p className="draft-bar-count">
        {count} change{count !== 1 ? "s" : ""} staged
      </p>

      <ul className="draft-bar-list">
        {actions.map((action) => (
          <li key={action.type === "create" ? action.id : action.entryId}>
            <span className="draft-bar-item-label">
              {actionLabel(action, staff, entries)}
            </span>
            <button
              type="button"
              className="draft-bar-remove"
              aria-label="Remove this change"
              onClick={() =>
                onRemoveAction(
                  action.type === "create" ? action.id : action.entryId,
                )
                }
              >
                ✕
              </button>
          </li>
        ))}
      </ul>

      <div className="draft-bar-actions">
        <button
          type="button"
          className="draft-bar-button draft-bar-button--discard"
          onClick={handleDiscard}
          disabled={submitting}
        >
          Discard all
        </button>
        <button
          type="button"
          className={`draft-bar-button draft-bar-button--submit ${
            success ? "success" : ""
          }`}
          onClick={handleSubmit}
          disabled={submitting || count === 0}
        >
          {submitting ? "Submitting…" : success ? "Submitted ✓" : "Submit changes"}
        </button>
      </div>
    </aside>
  );
}
