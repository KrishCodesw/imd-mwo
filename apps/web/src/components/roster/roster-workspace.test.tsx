// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthContextValue } from "@/lib/auth/provider";
import type { MonthlyRoster } from "@/lib/api/types";

const authState = vi.hoisted(() => ({
  value: null as unknown as AuthContextValue,
}));

const rosterApi = vi.hoisted(() => ({
  fetchMonthlyRoster: vi.fn(),
  createRosterEntry: vi.fn(),
  updateRosterEntry: vi.fn(),
  deleteRosterEntry: vi.fn(),
}));

const exportApi = vi.hoisted(() => ({
  downloadRosterExport: vi.fn(),
}));

vi.mock("@/lib/auth/provider", () => ({
  useAuth: () => authState.value,
}));

vi.mock("@/lib/roster/export", () => ({
  downloadRosterExport: exportApi.downloadRosterExport,
}));

vi.mock("@/lib/api/client", () => ({
  fetchMonthlyRoster: rosterApi.fetchMonthlyRoster,
  createRosterEntry: rosterApi.createRosterEntry,
  updateRosterEntry: rosterApi.updateRosterEntry,
  deleteRosterEntry: rosterApi.deleteRosterEntry,
  createAbortController: () => new AbortController(),
  RosterApiError: class RosterApiError extends Error {
    code: string;
    status: number;
    details: Array<{ path: string; message: string }> = [];

    constructor(
      message: string,
      init?: { code?: string; status?: number },
    ) {
      super(message);
      this.code = init?.code ?? "ROSTER_ERROR";
      this.status = init?.status ?? 0;
    }
  },
}));

vi.mock("@/components/roster/discoverability", async () => {
  const React = await import("react");
  return {
    Discoverability: () =>
      React.createElement("div", { "data-testid": "discoverability" }),
  };
});

import { RosterWorkspace } from "@/components/roster/roster-workspace";

const MONTH = "2026-10";
const DATE = "2026-10-30";
const DRAFT_KEY = `roster:draft:${MONTH}`;

const roster: MonthlyRoster = {
  month: MONTH,
  days: [
    {
      date: DATE,
      location: "MWO",
      entries: [
        {
          id: "entry-1",
          staff_id: "aarti-thakur",
          name: "Aarti Thakur",
          designation: "Meteorologist-A",
          group: "Meteorologist",
          duty: "M",
          source: "roster",
        },
      ],
    },
  ],
};

function authValue(canWriteRoster: boolean): AuthContextValue {
  return {
    user: {
      id: "user-1",
      email: canWriteRoster ? "admin@mwo.local" : "employee@mwo.local",
      name: canWriteRoster ? "Admin User" : "Employee User",
      role: canWriteRoster ? "ADMIN" : "EMPLOYEE",
      permissions: canWriteRoster
        ? ["roster:read", "roster:write"]
        : ["roster:read", "staff:read:self"],
      staff_id: canWriteRoster ? null : "aarti-thakur",
    },
    status: "authenticated",
    canWriteRoster,
    canWriteLeave: canWriteRoster,
    canApproveLeave: canWriteRoster,
    login: vi.fn(),
    logout: vi.fn(),
    logoutEverywhere: vi.fn(),
  };
}

function seedDraft(): void {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      actions: [
        {
          type: "create",
          id: "draft-1",
          staffId: "aarti-thakur",
          date: DATE,
          location: "MWO",
          duty: "OFF",
        },
      ],
    }),
  );
  localStorage.setItem(
    `${DRAFT_KEY}:meta`,
    JSON.stringify({ savedAt: Date.now() }),
  );
}

async function renderWorkspace(canWriteRoster: boolean) {
  authState.value = authValue(canWriteRoster);
  render(<RosterWorkspace initialDate={DATE} />);
  await screen.findAllByText("Aarti Thakur");
}

function rosterCell(): HTMLElement {
  return screen.getByTitle(`Aarti Thakur, ${DATE}`);
}

describe("RosterWorkspace read-only access", () => {
  beforeEach(() => {
    localStorage.clear();
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("still offers the Excel export to a read-only user", async () => {
    exportApi.downloadRosterExport.mockResolvedValue(`duty-roster-${MONTH}.xlsx`);
    await renderWorkspace(false);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(exportApi.downloadRosterExport).toHaveBeenCalledWith(MONTH);
    });
  });

  it("hides every roster write control from a user without roster:write", async () => {
    await renderWorkspace(false);

    expect(screen.getByText("Read-only access")).toBeTruthy();
    expect(
      screen.getByText("You can view the roster but not change it."),
    ).toBeTruthy();
    expect(screen.queryByText("Edit mode")).toBeNull();
    expect(screen.queryByText("Apply template")).toBeNull();
    expect(screen.queryByTestId("discoverability")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /remove staged addition/i }),
    ).toBeNull();
  });

  it("does not expose cell editing or staged drafts to a read-only user", async () => {
    seedDraft();
    await renderWorkspace(false);

    const cell = rosterCell();
    expect(within(cell).queryAllByRole("button")).toHaveLength(0);
    expect(within(cell).queryByText(/pending/i)).toBeNull();
    expect(screen.queryByText("OFF")).toBeNull();
  });

  it("ignores edit and undo shortcuts for a read-only user", async () => {
    const user = userEvent.setup();
    await renderWorkspace(false);

    await user.click(rosterCell());
    await user.keyboard("{Control>}k{/Control}");
    await user.keyboard("{Control>}z{/Control}");

    const cell = rosterCell();
    expect(within(cell).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("Edit mode")).toBeNull();
    expect(rosterApi.createRosterEntry).not.toHaveBeenCalled();
    expect(rosterApi.updateRosterEntry).not.toHaveBeenCalled();
    expect(rosterApi.deleteRosterEntry).not.toHaveBeenCalled();
  });
});

describe("RosterWorkspace admin access", () => {
  beforeEach(() => {
    localStorage.clear();
    rosterApi.fetchMonthlyRoster.mockResolvedValue(roster);
    exportApi.downloadRosterExport.mockResolvedValue(`duty-roster-${MONTH}.xlsx`);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("downloads the month as an Excel workbook from the toolbar", async () => {
    await renderWorkspace(true);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(exportApi.downloadRosterExport).toHaveBeenCalledWith(MONTH);
    });
    expect(screen.getByText(/Saved duty-roster-2026-10\.xlsx\./)).toBeTruthy();
  });

  it("reports an export failure without losing the roster", async () => {
    exportApi.downloadRosterExport.mockRejectedValue(new Error("Export unavailable."));
    await renderWorkspace(true);

    await userEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

    await waitFor(() => {
      expect(screen.getByText(/Export unavailable\./)).toBeTruthy();
    });
    expect(screen.getAllByText("Aarti Thakur").length).toBeGreaterThan(0);
  });

  it("keeps the staged editing flow for a user with roster:write", async () => {
    const user = userEvent.setup();
    seedDraft();
    await renderWorkspace(true);

    expect(screen.queryByText("Read-only access")).toBeNull();
    expect(screen.getByText("Edit mode")).toBeTruthy();
    expect(screen.getByText("Apply template")).toBeTruthy();
    expect(screen.getByTestId("discoverability")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Edit mode" }));

    await waitFor(() => {
      expect(screen.getByText("Editing")).toBeTruthy();
    });
    expect(screen.getAllByText("OFF").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: /remove staged addition/i }),
    ).toBeTruthy();
    expect(rosterApi.createRosterEntry).not.toHaveBeenCalled();
  });
});
