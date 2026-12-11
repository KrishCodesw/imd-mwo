import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", () => ({
  refreshRequest: vi.fn(),
}));

import { refreshRequest } from "./client";
import { refreshSession } from "./session";
import { clearSession, getAccessToken, getCurrentUser, setSession } from "./store";
import type { AuthSession, AuthUser } from "./types";

const user: AuthUser = {
  id: "usr_1",
  email: "employee@example.org",
  name: "Employee",
  role: "EMPLOYEE",
  permissions: ["roster:read"],
  staff_id: "aarti-thakur",
};

const session: AuthSession = {
  access_token: "new-access-token",
  token_type: "Bearer",
  expires_in: 900,
  user,
};

const refreshRequestMock = vi.mocked(refreshRequest);

beforeEach(() => {
  clearSession();
  refreshRequestMock.mockReset();
});

describe("refreshSession", () => {
  it("stores the session on success", async () => {
    refreshRequestMock.mockResolvedValue(session);

    await expect(refreshSession()).resolves.toEqual(session);
    expect(getAccessToken()).toBe("new-access-token");
    expect(getCurrentUser()).toEqual(user);
  });

  it("clears the session and resolves null on failure", async () => {
    setSession(session);
    refreshRequestMock.mockRejectedValue(new Error("no cookie"));

    await expect(refreshSession()).resolves.toBeNull();
    expect(getAccessToken()).toBeNull();
  });

  it("shares one refresh request between concurrent callers", async () => {
    refreshRequestMock.mockResolvedValue(session);

    const [first, second] = await Promise.all([
      refreshSession(),
      refreshSession(),
    ]);

    expect(refreshRequestMock).toHaveBeenCalledTimes(1);
    expect(first).toEqual(session);
    expect(second).toEqual(session);
  });

  it("allows a later refresh after the previous one settled", async () => {
    refreshRequestMock.mockResolvedValue(session);

    await refreshSession();
    await refreshSession();

    expect(refreshRequestMock).toHaveBeenCalledTimes(2);
  });
});
