import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSession,
  getAccessToken,
  getCurrentUser,
  getSnapshot,
  setSession,
  setUser,
  subscribe,
} from "./store";
import type { AuthSession, AuthUser } from "./types";

const user: AuthUser = {
  id: "usr_1",
  email: "admin@example.org",
  name: "Roster Admin",
  role: "ADMIN",
  permissions: ["roster:read", "roster:write"],
  staff_id: null,
};

const session: AuthSession = {
  access_token: "access-token",
  token_type: "Bearer",
  expires_in: 900,
  user,
};

beforeEach(() => {
  clearSession();
});

describe("auth store", () => {
  it("starts empty", () => {
    expect(getAccessToken()).toBeNull();
    expect(getCurrentUser()).toBeNull();
    expect(getSnapshot().user).toBeNull();
  });

  it("stores the session in memory", () => {
    setSession(session);

    expect(getAccessToken()).toBe("access-token");
    expect(getCurrentUser()).toEqual(user);
  });

  it("clears the session", () => {
    setSession(session);
    clearSession();

    expect(getAccessToken()).toBeNull();
    expect(getCurrentUser()).toBeNull();
  });

  it("replaces the user without losing the access token", () => {
    setSession(session);
    setUser({ ...user, name: "Renamed Admin" });

    expect(getAccessToken()).toBe("access-token");
    expect(getCurrentUser()?.name).toBe("Renamed Admin");
  });

  it("notifies subscribers on change and stops after unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    setSession(session);
    expect(listener).toHaveBeenCalledTimes(1);

    clearSession();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    setSession(session);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("does not notify when clearing an already empty store", () => {
    const listener = vi.fn();
    subscribe(listener);

    clearSession();

    expect(listener).not.toHaveBeenCalled();
  });
});
