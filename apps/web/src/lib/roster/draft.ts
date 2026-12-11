import type { RosterEntryView, RosterStaff } from "@/lib/roster/adapter";
import type { RosterLocation } from "@/lib/api/types";

/**
 * Draft state for roster write operations.
 *
 * Drafts are staged in memory and persisted to localStorage so they survive
 * page refreshes. Nothing is written to the Fastify API until the user
 * explicitly submits.
 */

/** A pending create action (no server entryId yet). */
type DraftCreate = {
  type: "create";
  id: string; // client-generated temporary id
  staffId: string;
  date: string;
  location: RosterLocation;
  duty: string;
};

/** A pending update action. */
type DraftUpdate = {
  type: "update";
  entryId: string;
  duty: string;
  location?: RosterLocation;
};

/** A pending delete action. */
type DraftDelete = {
  type: "delete";
  entryId: string;
};

export type DraftAction = DraftCreate | DraftUpdate | DraftDelete;

export type DraftState = {
  actions: DraftAction[];
};

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function draftKey(month: string): string {
  return `roster:draft:${month}`;
}

function draftMetaKey(month: string): string {
  return `roster:draft:${month}:meta`;
}

type DraftMeta = {
  savedAt: number;
};

/** Generate a client-side temporary id for create actions. */
function draftCreateId(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Load draft state for a month from localStorage, respecting TTL. */
export function loadDraft(month: string): DraftState {
  if (typeof window === "undefined") {
    return { actions: [] };
  }

  try {
    const raw = localStorage.getItem(draftKey(month));
    if (!raw) return { actions: [] };

    const metaRaw = localStorage.getItem(draftMetaKey(month));
    const meta: DraftMeta | null = metaRaw ? JSON.parse(metaRaw) : null;

    if (meta && Date.now() - meta.savedAt > DRAFT_TTL_MS) {
      clearDraft(month);
      return { actions: [] };
    }

    const parsed = JSON.parse(raw) as DraftState;
    return {
      actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    };
  } catch {
    return { actions: [] };
  }
}

/** Persist draft state for a month to localStorage. */
export function saveDraft(month: string, state: DraftState): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(draftKey(month), JSON.stringify(state));
    localStorage.setItem(
      draftMetaKey(month),
      JSON.stringify({ savedAt: Date.now() } as DraftMeta),
    );
  } catch {
    // localStorage may be disabled or quota exceeded; ignore silently.
  }
}

/** Clear draft state for a month from localStorage. */
export function clearDraft(month: string): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.removeItem(draftKey(month));
    localStorage.removeItem(draftMetaKey(month));
  } catch {
    // ignore
  }
}

/** Add a create action to the draft. */
export function draftCreate(
  state: DraftState,
  staffId: string,
  date: string,
  location: RosterLocation,
  duty: string,
): DraftState {
  const action: DraftCreate = {
    type: "create",
    id: draftCreateId(),
    staffId,
    date,
    location,
    duty,
  };
  return { actions: [...state.actions, action] };
}

/** Add an update action to the draft, replacing any existing update for the same entry. */
export function draftUpdate(
  state: DraftState,
  entryId: string,
  duty: string,
  location?: RosterLocation,
): DraftState {
  const existingIndex = state.actions.findIndex(
    (a) => a.type === "update" && a.entryId === entryId,
  );
  const action: DraftUpdate = {
    type: "update",
    entryId,
    duty,
    ...(location ? { location } : {}),
  };

  if (existingIndex >= 0) {
    const next = [...state.actions];
    next[existingIndex] = action;
    return { actions: next };
  }

  return { actions: [...state.actions, action] };
}

/** Add a delete action to the draft, replacing any existing create/update for the same entry. */
export function draftDelete(
  state: DraftState,
  entryId: string,
): DraftState {
  const filtered = state.actions.filter(
    (a) => !(a.type === "update" || a.type === "create") && a.entryId !== entryId,
  );

  // If there was a create action for this temp id, remove it too.
  const hasCreate = state.actions.some(
    (a) => a.type === "create" && a.id === entryId,
  );

  const next = hasCreate
    ? state.actions.filter(
        (a) => a.type !== "create" || a.id !== entryId,
      )
    : filtered;

  return { actions: [...next, { type: "delete", entryId }] };
}

/** Remove a specific draft action by its identity (entryId or temp id). */
export function removeDraftAction(
  state: DraftState,
  identity: string,
): DraftState {
  return {
    actions: state.actions.filter(
      (a) =>
        a.type === "create"
          ? a.id !== identity && a.staffId !== identity
          : a.entryId !== identity,
    ),
  };
}

/** Return the count of pending draft actions. */
export function draftCount(state: DraftState): number {
  return state.actions.length;
}

/**
 * Validate draft actions for obvious conflicts before submit.
 * Returns an array of human-readable conflict messages.
 */
export function validateDraft(
  state: DraftState,
  staff: RosterStaff[],
  existingEntries: RosterEntryView[],
): string[] {
  const conflicts: string[] = [];
  const seen = new Set<string>(); // staffId + date key

  for (const action of state.actions) {
    if (action.type === "create") {
      const key = `${action.staffId}|${action.date}`;
      if (seen.has(key)) {
        conflicts.push(
          `Duplicate duty for ${staffName(
            staff,
            action.staffId,
          )} on ${action.date}`,
        );
      }
      seen.add(key);

      // Check against existing server entries for same staff + date
      const existing = existingEntries.find(
        (e) => e.staffId === action.staffId && e.date === action.date,
      );
      if (existing) {
        conflicts.push(
          `${staffName(staff, action.staffId)} already has a duty on ${action.date}`,
        );
      }
    }
  }

  return conflicts;
}

function staffName(
  staff: RosterStaff[],
  staffId: string,
): string {
  const s = staff.find((s) => s.staffId === staffId);
  return s ? s.name : staffId;
}
