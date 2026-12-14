import type { LeaveBlock } from "@/lib/leave/types";

/**
 * Approved leave indexed by staff and date for the roster views. The overlay is
 * read-only: it never changes or hides a duty entry.
 */
export type LeaveOverlay = Map<string, Map<string, LeaveBlock>>;

export function buildLeaveOverlay(blocks: LeaveBlock[]): LeaveOverlay {
  const overlay: LeaveOverlay = new Map();

  for (const block of blocks) {
    const byDate = overlay.get(block.staff_id) ?? new Map<string, LeaveBlock>();
    byDate.set(block.date, block);
    overlay.set(block.staff_id, byDate);
  }

  return overlay;
}

export function getApprovedLeaveFor(
  overlay: LeaveOverlay | undefined,
  staffId: string,
  date: string,
): LeaveBlock | null {
  return overlay?.get(staffId)?.get(date) ?? null;
}
