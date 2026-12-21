import { describe, expect, it } from "vitest";
import { canAccessCoverLedger, canAccessPersonalLeave } from "./access";
import type { AuthUser } from "./types";

function admin(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "user-admin",
    email: "admin@mwo.local",
    name: "Admin",
    role: "ADMIN",
    permissions: [],
    staff_id: null,
    ...overrides,
  };
}

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "user-1",
    email: "user@mwo.local",
    name: "User",
    role: "EMPLOYEE",
    permissions: ["leave:read", "leave:write"],
    staff_id: "aarti-thakur",
    ...overrides,
  };
}

describe("canAccessPersonalLeave", () => {
  it("allows an employee with the leave permission", () => {
    expect(canAccessPersonalLeave(user(), true)).toBe(true);
  });

  it("allows an employee even without the leave write permission", () => {
    // The local database may not have seeded leave permissions yet. Employees
    // keep the screen; the API still rejects requests they cannot make.
    expect(canAccessPersonalLeave(user(), false)).toBe(true);
  });

  it("allows an employee with no staff link to reach the screen", () => {
    expect(
      canAccessPersonalLeave(user({ staff_id: null }), false),
    ).toBe(true);
  });

  it("denies an unlinked administrator even with the permission", () => {
    expect(
      canAccessPersonalLeave(user({ role: "ADMIN", staff_id: null }), true),
    ).toBe(false);
  });

  it("denies a linked administrator without the permission", () => {
    expect(
      canAccessPersonalLeave(user({ role: "ADMIN" }), false),
    ).toBe(false);
  });

  it("allows a linked administrator with the permission", () => {
    expect(
      canAccessPersonalLeave(user({ role: "ADMIN" }), true),
    ).toBe(true);
  });

  it("denies an anonymous user", () => {
    expect(canAccessPersonalLeave(null, true)).toBe(false);
  });
});

describe("canAccessCoverLedger", () => {
  it("allows an administrator and denies an employee or anonymous user", () => {
    expect(canAccessCoverLedger(admin())).toBe(true);
    expect(canAccessCoverLedger(user({ role: "EMPLOYEE" }))).toBe(false);
    expect(canAccessCoverLedger(null)).toBe(false);
  });
});
