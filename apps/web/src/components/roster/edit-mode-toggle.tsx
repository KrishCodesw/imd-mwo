"use client";

import { useId } from "react";

type EditModeToggleProps = {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
};

export function EditModeToggle({
  enabled,
  onChange,
}: EditModeToggleProps) {
  const buttonId = useId();
  const hintId = useId();

  return (
    <div className="control-field edit-mode-field">
      <label htmlFor={buttonId} className="edit-mode-label">
        Edit mode
      </label>
      <button
        id={buttonId}
        type="button"
        className={`edit-mode-button ${enabled ? "edit-mode-button--on" : ""}`}
        aria-pressed={enabled}
        aria-describedby={hintId}
        onClick={() => onChange(!enabled)}
      >
        {enabled ? "Editing" : "Edit"}
      </button>
      {enabled ? (
        <p id={hintId} className="edit-mode-hint">
          Click a cell to stage a duty change. Nothing is saved until you
          submit.
        </p>
      ) : null}
    </div>
  );
}
