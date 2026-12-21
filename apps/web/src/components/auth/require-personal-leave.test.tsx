// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { AuthContextValue } from "@/lib/auth/provider";
import type { AuthUser } from "@/lib/auth/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { RequirePersonalLeave } from "@/components/auth/require-personal-leave";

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

function auth(userValue: AuthUser, canWriteLeave: boolean): AuthContextValue {
  return {
    user: userValue,
    status: "authenticated",
    canWriteRoster: userValue.role === "ADMIN",
    canWriteLeave,
    canApproveLeave: userValue.role === "ADMIN",
    canWriteAttendance: userValue.role === "ADMIN",
    canReadCover: userValue.role === "ADMIN",
    canWriteCover: userValue.role === "ADMIN",
    canApproveCover: userValue.role === "ADMIN",
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
  };
}

function renderGuard(userValue: AuthUser, canWriteLeave: boolean) {
  authState.value = auth(userValue, canWriteLeave);
  render(
    <RequirePersonalLeave>
      <p>Personal leave workspace</p>
    </RequirePersonalLeave>,
  );
}

describe("RequirePersonalLeave route guard", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the workspace for an employee with leave permission", () => {
    renderGuard(user({ role: "EMPLOYEE" }), true);

    expect(screen.getByText("Personal leave workspace")).toBeTruthy();
  });

  it("renders the workspace for an employee without leave permission", () => {
    // A local database may not have seeded leave permissions. Employees still
    // reach the screen; the API remains the authority on submission.
    renderGuard(user({ role: "EMPLOYEE" }), false);

    expect(screen.getByText("Personal leave workspace")).toBeTruthy();
  });

  it("renders the workspace for an employee without a staff link", () => {
    renderGuard(user({ role: "EMPLOYEE", staff_id: null }), false);

    expect(screen.getByText("Personal leave workspace")).toBeTruthy();
  });

  it("blocks an unlinked administrator and points to the leave calendar", () => {
    renderGuard(user({ role: "ADMIN", staff_id: null }), true);

    expect(screen.queryByText("Personal leave workspace")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "My leave is not available for this account",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Leave calendar" })).toBeTruthy();
  });

  it("blocks a linked administrator without leave permission", () => {
    renderGuard(user({ role: "ADMIN" }), false);

    expect(screen.queryByText("Personal leave workspace")).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "My leave is not available for this account",
      }),
    ).toBeTruthy();
  });

  it("allows a linked administrator with leave permission", () => {
    renderGuard(user({ role: "ADMIN" }), true);

    expect(screen.getByText("Personal leave workspace")).toBeTruthy();
  });
});
