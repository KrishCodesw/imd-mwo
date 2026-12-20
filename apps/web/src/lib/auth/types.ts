/**
 * Auth contract types for the MWO Duty Roster API.
 *
 * These mirror `docs/contracts/auth.schema.json`. The access token is short
 * lived and kept in memory only. The refresh token is never part of these
 * bodies: the API stores it in an HttpOnly cookie.
 */

export type UserRole = "ADMIN" | "EMPLOYEE";

/** The signed-in user as returned by the API. */
export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  permissions: string[];
  staff_id: string | null;
};

/** Response body from POST /api/auth/login and POST /api/auth/refresh. */
export type AuthSession = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  user: AuthUser;
};

/** One active session from GET /api/auth/sessions. */
export type AuthSessionInfo = {
  id: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string;
  user_agent: string | null;
  is_current: boolean;
};

/** Permission keys the frontend can use to tailor the interface. */
export const PERMISSIONS = {
  ROSTER_READ: "roster:read",
  ROSTER_WRITE: "roster:write",
  STAFF_READ: "staff:read",
  STAFF_READ_SELF: "staff:read:self",
  SESSION_MANAGE_SELF: "session:manage:self",
  SESSION_MANAGE_ANY: "session:manage:any",
  USER_MANAGE: "user:manage",
  LEAVE_READ: "leave:read",
  LEAVE_WRITE: "leave:write",
  LEAVE_APPROVE: "leave:approve",
  ATTENDANCE_READ: "attendance:read",
  ATTENDANCE_WRITE: "attendance:write",
  ATTENDANCE_MANAGE: "attendance:manage",
  COVER_READ: "cover:read",
  COVER_WRITE: "cover:write",
  COVER_APPROVE: "cover:approve",
} as const;

export function hasPermission(user: AuthUser | null, permission: string): boolean {
  return Boolean(user?.permissions.includes(permission));
}
