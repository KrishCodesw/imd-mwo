"use client";

import type { DraftAction } from "@/lib/roster/draft";
import type {
  RosterEntryView,
  RosterStaff,
} from "@/lib/roster/adapter";
import { describeDraftAction } from "@/lib/roster/mobile";
import { MobileSheet } from "./mobile-sheet";
import styles from "./mobile-roster.module.css";

type MobileDraftTrayProps = {
  count: number;
  hasConflicts: boolean;
  submitting: boolean;
  onReview: () => void;
};

export function MobileDraftTray({
  count,
  hasConflicts,
  submitting,
  onReview,
}: MobileDraftTrayProps) {
  if (count === 0) return null;

  return (
    <div className={styles.tray}>
      <div className={styles.trayText} aria-live="polite">
        <span className={styles.trayCount}>
          {count} staged {count === 1 ? "change" : "changes"}
        </span>
        <span className={styles.trayHint}>
          {hasConflicts
            ? "Review the conflicts before submitting."
            : "Review before submitting to the live roster."}
        </span>
      </div>
      <button
        type="button"
        className={styles.trayButton}
        onClick={onReview}
        disabled={submitting}
      >
        {submitting ? "Submitting…" : "Review"}
      </button>
    </div>
  );
}

type MobileDraftReviewProps = {
  actions: DraftAction[];
  staff: RosterStaff[];
  entries: RosterEntryView[];
  conflicts: string[];
  submitting: boolean;
  success: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onDiscardAll: () => void;
  onRemoveAction: (identity: string) => void;
};

export function MobileDraftReview({
  actions,
  staff,
  entries,
  conflicts,
  submitting,
  success,
  onClose,
  onSubmit,
  onDiscardAll,
  onRemoveAction,
}: MobileDraftReviewProps) {
  return (
    <MobileSheet
      title="Review changes"
      subtitle="Nothing is written to the live roster until you submit."
      onClose={onClose}
      fullHeight
      footer={
        <>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onDiscardAll}
            disabled={submitting || actions.length === 0}
          >
            Discard all
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={onSubmit}
            disabled={submitting || actions.length === 0}
          >
            {submitting
              ? "Submitting…"
              : success
                ? "Submitted ✓"
                : "Submit changes"}
          </button>
        </>
      }
    >
      <p className={styles.draftSummary}>
        {actions.length} staged{" "}
        {actions.length === 1 ? "change" : "changes"}
      </p>

      {conflicts.length > 0 ? (
        <ul className={styles.conflictList} aria-label="Conflicts">
          {conflicts.map((message, index) => (
            <li className={styles.conflictItem} key={index}>
              {message}
            </li>
          ))}
        </ul>
      ) : null}

      {actions.length === 0 ? (
        <p className={styles.empty}>There are no staged changes.</p>
      ) : (
        <ul className={styles.draftList}>
          {actions.map((action) => {
            const identity =
              action.type === "create" ? action.id : action.entryId;

            return (
              <li
                className={styles.draftItem}
                key={`${action.type}-${identity}`}
              >
                <span className={styles.draftText}>
                  {describeDraftAction(action, staff, entries)}
                </span>
                <button
                  type="button"
                  className={styles.draftRemove}
                  aria-label="Remove this staged change"
                  disabled={submitting}
                  onClick={() => onRemoveAction(identity)}
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </MobileSheet>
  );
}
