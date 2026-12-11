"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dutyClass } from "@/lib/roster/duties";
import type { DutyCode } from "@/types/roster";
import type { RosterEntryView } from "@/lib/roster/adapter";
import type { DraftAction } from "@/lib/roster/draft";
import type { RosterLocation } from "@/lib/api/types";

const KNOWN_DUTY_CODES: readonly DutyCode[] = [
  "M",
  "E",
  "N",
  "M/N",
  "-",
  "OFF",
];

function isDutyCode(value: string): value is DutyCode {
  return KNOWN_DUTY_CODES.includes(value as DutyCode);
}

type EditableCellProps = {
  staffId: string;
  staffName: string;
  date: string;
  entries: RosterEntryView[];
  draftActions: DraftAction[];
  editMode: boolean;
  onStageCreate: (
    staffId: string,
    date: string,
    location: RosterLocation,
    duty: string,
  ) => void;
  onStageUpdate: (
    entryId: string,
    duty: string,
    location?: RosterLocation,
  ) => void;
  onStageDelete: (entryId: string) => void;
};

function stagedDuty(
  draftActions: DraftAction[],
  entryId: string | undefined,
  staffId: string,
  date: string,
): string | undefined {
  // Check update actions first
  if (entryId) {
    const update = draftActions.find(
      (a): a is Extract<DraftAction, { type: "update" }> =>
        a.type === "update" && a.entryId === entryId,
    );
    if (update) return update.duty;
  }

  // Check create actions for this staff + date
  const create = draftActions.find(
    (a): a is Extract<DraftAction, { type: "create" }> =>
      a.type === "create" && a.staffId === staffId && a.date === date,
  );
  if (create) return create.duty;

  return undefined;
}

function isStagedForDelete(
  draftActions: DraftAction[],
  entryId: string | undefined,
): boolean {
  return !!entryId && draftActions.some((a) => a.type === "delete" && a.entryId === entryId);
}

export function EditableCell({
  staffId,
  staffName,
  date,
  entries,
  draftActions,
  editMode,
  onStageCreate,
  onStageUpdate,
  onStageDelete,
}: EditableCellProps) {
  const [hovered, setHovered] = useState(false);
  const [chipHovered, setChipHovered] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const staged = stagedDuty(draftActions, entries[0]?.entryId, staffId, date);
  const pendingDelete = isStagedForDelete(
    draftActions,
    entries[0]?.entryId,
  );

  const showChips = editMode && (hovered || chipHovered);

  const clearHoverTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  const handleMouseEnter = () => {
    clearHoverTimer();
    setHovered(true);
  };

  const handleMouseLeave = () => {
    // Small delay so user can move from cell to chips
    timerRef.current = setTimeout(() => {
      setHovered(false);
    }, 150);
  };

  const handleChipMouseEnter = () => {
    clearHoverTimer();
    setChipHovered(true);
  };

  const handleChipMouseLeave = () => {
    timerRef.current = setTimeout(() => {
      setChipHovered(false);
      setHovered(false);
    }, 150);
  };

  const handleDutyClick = (duty: string) => {
    if (entries.length === 0) {
      onStageCreate(staffId, date, "MWO", duty);
    } else {
      onStageUpdate(entries[0].entryId, duty, entries[0].location);
    }
    setHovered(false);
    setChipHovered(false);
  };

  const handleDeleteClick = () => {
    if (entries.length > 0) {
      onStageDelete(entries[0].entryId);
    }
    setHovered(false);
    setChipHovered(false);
  };

  const displayDuty = staged ?? (entries.length > 0 ? entries[0].duty : undefined);
  const isStaged = !!staged || pendingDelete;

  return (
    <td
      className={
        "duty-cell" +
        (isStaged ? " duty-cell--staged" : "") +
        (pendingDelete ? " duty-cell--pending-delete" : "")
      }
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      title={
        entries.length === 0
          ? `${staffName}, ${date}: no entry`
          : entries.map((e) => `${e.date} ${e.location} · ${e.duty} · ${e.source}`).join("\n")
      }
    >
      <div className="duty-cell-content">
        {displayDuty ? (
          <span
            className={`duty-code ${
              isDutyCode(displayDuty) ? dutyClass(displayDuty) : ""
            } ${isStaged ? "duty-code--staged" : ""}`}
            title={isStaged ? `Staged: ${displayDuty}` : undefined}
          >
            {displayDuty}
          </span>
        ) : null}
        {showChips && (
          <div className="duty-cell-chips">
            {KNOWN_DUTY_CODES.map((code) => (
              <button
                type="button"
                className="duty-chip"
                key={code}
                aria-label={`Set duty to ${code}`}
                onMouseEnter={handleChipMouseEnter}
                onMouseLeave={handleChipMouseLeave}
                onClick={() => handleDutyClick(code)}
              >
                {code}
              </button>
            ))}
            {entries.length > 0 ? (
              <button
                type="button"
                className="duty-chip duty-chip--delete"
                aria-label="Delete this entry"
                onMouseEnter={handleChipMouseEnter}
                onMouseLeave={handleChipMouseLeave}
                onClick={handleDeleteClick}
              >
                ✕
              </button>
            ) : null}
          </div>
        )}
        {!showChips && editMode && entries.length === 0 && (
          <span className="duty-cell-add-hint" title="Click to add duty">
            +
          </span>
        )}
      </div>
    </td>
  );
}
