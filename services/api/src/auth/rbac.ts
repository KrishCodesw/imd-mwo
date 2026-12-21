export const ROLES = {
  ADMIN: "ADMIN",
  EMPLOYEE: "EMPLOYEE",
} as const;

export type RoleKey = (typeof ROLES)[keyof typeof ROLES];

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
  SHEET_READ: "sheet:read",
  SHEET_GENERATE: "sheet:generate",
  AUDIT_READ: "audit:read",
  ATTENDANCE_READ: "attendance:read",
  ATTENDANCE_WRITE: "attendance:write",
  ATTENDANCE_MANAGE: "attendance:manage",
  COVER_READ: "cover:read",
  COVER_WRITE: "cover:write",
  COVER_APPROVE: "cover:approve",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSIONS: Record<RoleKey, PermissionKey[]> = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
  [ROLES.EMPLOYEE]: [
    PERMISSIONS.ROSTER_READ,
    PERMISSIONS.STAFF_READ_SELF,
    PERMISSIONS.SESSION_MANAGE_SELF,
    PERMISSIONS.LEAVE_READ,
    PERMISSIONS.LEAVE_WRITE,
    PERMISSIONS.ATTENDANCE_READ,
  ],
};

export const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
  [PERMISSIONS.ROSTER_READ]: "Read duty rosters.",
  [PERMISSIONS.ROSTER_WRITE]: "Create, update and delete roster entries.",
  [PERMISSIONS.STAFF_READ]: "Read any staff member's roster.",
  [PERMISSIONS.STAFF_READ_SELF]: "Read the signed-in employee's own roster.",
  [PERMISSIONS.SESSION_MANAGE_SELF]: "View and revoke the signed-in user's sessions.",
  [PERMISSIONS.SESSION_MANAGE_ANY]: "View and revoke another user's sessions.",
  [PERMISSIONS.USER_MANAGE]: "Administrative user management.",
  [PERMISSIONS.LEAVE_READ]: "Read leave requests and balances.",
  [PERMISSIONS.LEAVE_WRITE]: "Create, submit, and cancel own leave requests (admins: any staff).",
  [PERMISSIONS.LEAVE_APPROVE]: "Approve or reject leave requests.",
  [PERMISSIONS.SHEET_READ]: "Read generated duty arrangement sheets.",
  [PERMISSIONS.SHEET_GENERATE]: "Generate a duty arrangement sheet and submit a roster month.",
  [PERMISSIONS.AUDIT_READ]: "Read the audit history.",
  [PERMISSIONS.ATTENDANCE_READ]: "Read attendance records.",
  [PERMISSIONS.ATTENDANCE_WRITE]: "Record, update and clear attendance.",
  [PERMISSIONS.ATTENDANCE_MANAGE]: "Manage the attendance status catalog.",
  [PERMISSIONS.COVER_READ]: "Read cover, swap and cancellation ledger records.",
  [PERMISSIONS.COVER_WRITE]: "Propose cover, swap and cancellation changes.",
  [PERMISSIONS.COVER_APPROVE]: "Approve, reject and cancel cover, swap and cancellation changes.",
};
