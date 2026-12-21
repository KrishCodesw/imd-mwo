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

vi.mock("next/navigation", () => ({
  usePathname: () => "/roster",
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

import { MainNav } from "@/components/nav/main-nav";

function user(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "user-1",
    email: "user@mwo.local",
    name: "User",
    role: "EMPLOYEE",
    permissions: ["roster:read", "leave:read", "leave:write"],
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

function renderNav(userValue: AuthUser, canWriteLeave: boolean) {
  authState.value = auth(userValue, canWriteLeave);
  render(<MainNav />);
}

describe("MainNav role-based links", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows all three links to an employee", () => {
    renderNav(user({ role: "EMPLOYEE" }), true);

    expect(screen.getByRole("link", { name: "Duty roster" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Leave calendar" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "My leave" })).toBeTruthy();
  });

  it("keeps My leave for an employee without the leave permission", () => {
    // Permissions may be missing in a local database. Navigation stays
    // role-based; the API still enforces authorization on submission.
    renderNav(user({ role: "EMPLOYEE" }), false);

    expect(screen.getByRole("link", { name: "My leave" })).toBeTruthy();
  });

  it("hides My leave from an administrator without a staff record", () => {
    renderNav(user({ role: "ADMIN", staff_id: null }), true);

    expect(screen.getByRole("link", { name: "Duty roster" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Leave calendar" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "My leave" })).toBeNull();
  });

  it("hides My leave from a linked administrator without leave permission", () => {
    renderNav(user({ role: "ADMIN" }), false);

    expect(screen.queryByRole("link", { name: "My leave" })).toBeNull();
  });

  it("shows the duty sheet link to an administrator only", () => {
    renderNav(user({ role: "ADMIN" }), true);

    expect(screen.getByRole("link", { name: "Duty sheets" })).toBeTruthy();
  });

  it("hides the duty sheet link from an employee", () => {
    renderNav(user({ role: "EMPLOYEE" }), true);

    expect(screen.queryByRole("link", { name: "Duty sheets" })).toBeNull();
  });

  it("hides the duty sheet link while the session is unknown", () => {
    authState.value = {
      ...auth(user(), true),
      user: null,
      status: "loading",
    };
    render(<MainNav />);

    expect(screen.queryByRole("link", { name: "Duty sheets" })).toBeNull();
  });

  it("shows the cover ledger link to an administrator only", () => {
    renderNav(user({ role: "ADMIN" }), true);

    expect(screen.getByRole("link", { name: "Cover & swap" })).toBeTruthy();
  });

  it("hides the cover ledger link from an employee", () => {
    renderNav(user({ role: "EMPLOYEE" }), true);

    expect(screen.queryByRole("link", { name: "Cover & swap" })).toBeNull();
  });

  it("shows My leave to a linked administrator with leave permission", () => {
    renderNav(user({ role: "ADMIN" }), true);

    expect(screen.getByRole("link", { name: "My leave" })).toBeTruthy();
  });

  it("hides My leave while the session is unknown", () => {
    authState.value = {
      ...auth(user(), true),
      user: null,
      status: "loading",
    };
    render(<MainNav />);

    expect(screen.queryByRole("link", { name: "My leave" })).toBeNull();
  });
});
