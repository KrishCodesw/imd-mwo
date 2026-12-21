import type { AuthUser } from "./types";

/**
 * Personal leave is the employee self-service screen at `/leave/requests`.
 *
 * Employees use it to create and manage their own requests. Access is granted
 * by role: an authenticated employee can always reach the screen, even when the
 * local database has not seeded the leave permissions yet. The API remains the
 * authority and still rejects any request the account is not permitted to make,
 * so the form surfaces that error instead of hiding the screen.
 *
 * Administrators only get the screen when the account is linked to a staff
 * record and holds the personal leave permission; approving and rejecting
 * always happens from the leave calendar.
 */
export function canAccessPersonalLeave(
  user: AuthUser | null,
  canWriteLeave: boolean,
): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return Boolean(user.staff_id) && canWriteLeave;
  return true;
}

/**
 * The duty sheet workspace at `/sheets` is administrative: it submits a roster
 * month, generates the duty arrangement sheet and reads the audit history.
 *
 * Access is role-based, like the other screens, because a local database may
 * not have seeded the sheet permissions yet. The API is still the authority and
 * rejects any call the account is not permitted to make.
 */
export function canAccessDutySheets(user: AuthUser | null): boolean {
  return user?.role === "ADMIN";
}

/**
 * The cover, swap and cancellation ledger at `/ledger` is administrative.
 * Access is role-based for the same reason as `/sheets`: a local database may
 * not have seeded the cover permissions yet. The API still enforces
 * `cover:read`, `cover:write` and `cover:approve`.
 */
export function canAccessCoverLedger(user: AuthUser | null): boolean {
  return user?.role === "ADMIN";
}
