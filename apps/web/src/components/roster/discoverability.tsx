"use client";

import { useEffect, useMemo, useRef, useState } from "react";

const DISMISSED_KEY = "roster:discoverability:dismissed";

type HintId =
  | "edit-mode-intro"
  | "hover-chips"
  | "delete-chip"
  | "submit-undo"
  | "keyboard-shortcuts";

type DismissedHints = Partial<Record<HintId, boolean>>;

function getDismissed(): DismissedHints {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return raw ? (JSON.parse(raw) as DismissedHints) : {};
  } catch {
    return {};
  }
}

function dismissHint(hint: HintId): void {
  if (typeof window === "undefined") return;
  try {
    const current = getDismissed();
    localStorage.setItem(
      DISMISSED_KEY,
      JSON.stringify({ ...current, [hint]: true }),
    );
  } catch {
    // ignore
  }
}

type DiscoverabilityProps = {
  editMode: boolean;
  canUndo: boolean;
  onUndo: () => void;
};

export function Discoverability({
  editMode,
  canUndo,
  onUndo,
}: DiscoverabilityProps) {
  const dismissed = useMemo(() => getDismissed(), []);
  const [toasts, setToasts] = useState<Array<{
    id: string;
    text: string;
    onClick?: () => void;
  }>>([]);

  const editModeShownRef = useRef(false);
  const submittedShownRef = useRef(false);

  // Show intro toast when edit mode is first entered
  useEffect(() => {
    if (editMode && !editModeShownRef.current && !dismissed["edit-mode-intro"]) {
      editModeShownRef.current = true;
      const id = `toast-${Date.now()}`;
      setToasts((prev) => [
        ...prev,
        {
          id,
          text: "Edit mode: click any duty cell to stage a change. Nothing is saved until you click Submit.",
        },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6000);
    }
  }, [editMode, dismissed["edit-mode-intro"]]);

  // Reset intro ref when edit mode is turned off
  useEffect(() => {
    if (!editMode) editModeShownRef.current = false;
  }, [editMode]);

  // Show undo toast after submit
  useEffect(() => {
    if (
      canUndo &&
      !submittedShownRef.current &&
      !dismissed["submit-undo"]
    ) {
      submittedShownRef.current = true;
      const id = `toast-submit-${Date.now()}`;
      setToasts((prev) => [
        ...prev,
        {
          id,
          text: "Roster submitted · Press ⌘Z / Ctrl+Z to undo",
          onClick: onUndo,
        },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    }
  }, [canUndo, dismissed["submit-undo"], onUndo]);

  // Reset undo ref when undo is no longer available
  useEffect(() => {
    if (!canUndo) submittedShownRef.current = false;
  }, [canUndo]);

  const dismiss = (hint: HintId) => {
    dismissHint(hint);
  };

  return (
    <>
      {editMode && !dismissed["hover-chips"] && (
        <div className="discover-hint discover-hint--chips" role="tooltip">
          Click a duty code to stage it. Changes turn amber until you submit.
          <button
            type="button"
            className="discover-hint-dismiss"
            onClick={() => dismiss("hover-chips")}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {editMode && !dismissed["delete-chip"] && (
        <div className="discover-hint discover-hint--delete" role="tooltip">
          ✕ stages a deletion. Submit to confirm, or discard before submitting.
          <button
            type="button"
            className="discover-hint-dismiss"
            onClick={() => dismiss("delete-chip")}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {!dismissed["keyboard-shortcuts"] && (
        <div className="discover-hint discover-hint--keyboard" role="tooltip">
          ⌘K Quick Edit · Esc Cancel · ⌘Z Undo (after submit)
          <button
            type="button"
            className="discover-hint-dismiss"
            onClick={() => dismiss("keyboard-shortcuts")}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      <div className="toast-container">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast"
            role="status"
            aria-live="polite"
            onClick={() => t.onClick?.()}
            style={{ cursor: t.onClick ? "pointer" : "default" }}
          >
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
