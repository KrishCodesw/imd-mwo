import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  refreshSession: vi.fn(),
}));

import {
  createAbortController,
  fetchMonthlyRoster,
} from "@/lib/api/client";
import { refreshSession } from "@/lib/auth/session";
import { clearSession, setSession } from "@/lib/auth/store";
import type { AuthSession } from "@/lib/auth/types";
import type { MonthlyRoster } from "@/lib/api/types";

const BASE_URL = "http://localhost:4000";

const rosterBody: MonthlyRoster = {
  month: "2026-10",
  days: [
    {
      date: "2026-10-29",
      location: "MWO",
      entries: [
        {
          id: "entry-1",
          staff_id: "aarti-thakur",
          name: "Aarti Thakur",
          designation: "Meteorologist-A",
          group: "Meteorologist",
          duty: "E",
          source: "roster",
        },
      ],
    },
  ],
};

const refreshedSession: AuthSession = {
  access_token: "refreshed-token",
  token_type: "Bearer",
  expires_in: 900,
  user: {
    id: "usr_1",
    email: "admin@example.org",
    name: "Admin",
    role: "ADMIN",
    permissions: ["roster:read", "roster:write"],
    staff_id: null,
  },
};

const refreshSessionMock = vi.mocked(refreshSession);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(response: Response): void {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
}

function requestHeaders(call: number): Headers {
  const init = vi.mocked(fetch).mock.calls[call]?.[1];
  return new Headers(init?.headers);
}

function signedInSession(): AuthSession {
  return {
    access_token: "access-token",
    token_type: "Bearer",
    expires_in: 900,
    user: refreshedSession.user,
  };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = BASE_URL;
  clearSession();
  refreshSessionMock.mockReset();
  refreshSessionMock.mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.NEXT_PUBLIC_API_BASE_URL;
});

describe("fetchMonthlyRoster", () => {
  it("returns the parsed monthly roster for a successful response", async () => {
    mockFetch(jsonResponse(rosterBody));

    const result = await fetchMonthlyRoster("2026-10");

    expect(fetch).toHaveBeenCalledWith(
      `${BASE_URL}/api/rosters/2026-10`,
      expect.anything(),
    );
    expect(result).toEqual(rosterBody);
  });

  it("sends credentials so the refresh cookie is available", async () => {
    mockFetch(jsonResponse(rosterBody));

    await fetchMonthlyRoster("2026-10");

    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    expect(init?.credentials).toBe("include");
  });

  it("attaches the in-memory access token", async () => {
    setSession(signedInSession());
    mockFetch(jsonResponse(rosterBody));

    await fetchMonthlyRoster("2026-10");

    expect(requestHeaders(0).get("authorization")).toBe("Bearer access-token");
  });

  it("returns an empty month when the roster has no days", async () => {
    mockFetch(jsonResponse({ month: "2026-11", days: [] }));

    const result = await fetchMonthlyRoster("2026-11");

    expect(result).toEqual({ month: "2026-11", days: [] });
  });

  it("passes an abort signal to fetch", async () => {
    mockFetch(jsonResponse(rosterBody));
    const controller = createAbortController();

    await fetchMonthlyRoster("2026-10", controller.signal);

    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it("refreshes once and retries the request after a 401", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: "SESSION_REVOKED",
              message: "The session is no longer valid.",
            },
          },
          401,
        ),
      )
      .mockResolvedValueOnce(jsonResponse(rosterBody));
    vi.stubGlobal("fetch", fetchMock);
    refreshSessionMock.mockResolvedValue(refreshedSession);

    const result = await fetchMonthlyRoster("2026-10");

    expect(refreshSessionMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(requestHeaders(1).get("authorization")).toBe("Bearer refreshed-token");
    expect(result).toEqual(rosterBody);
  });

  it("does not retry when the session cannot be refreshed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "SESSION_REVOKED",
            message: "The session is no longer valid.",
          },
        },
        401,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    refreshSessionMock.mockResolvedValue(null);

    await expect(fetchMonthlyRoster("2026-10")).rejects.toMatchObject({
      code: "SESSION_REVOKED",
      status: 401,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws an ApiError with the API error envelope on validation error", async () => {
    mockFetch(
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "The request is not valid.",
            details: [{ path: "month", message: "month must use YYYY-MM" }],
          },
        },
        400,
      ),
    );

    await expect(fetchMonthlyRoster("2026-13")).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      message: "The request is not valid.",
      details: [{ path: "month", message: "month must use YYYY-MM" }],
    });
  });

  it("throws an ApiError on a server error", async () => {
    mockFetch(
      jsonResponse(
        {
          error: { code: "INTERNAL_ERROR", message: "Database unavailable" },
        },
        500,
      ),
    );

    await expect(fetchMonthlyRoster("2026-10")).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      status: 500,
      message: "Database unavailable",
    });
  });

  it("throws a NETWORK_ERROR on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed to fetch")));

    await expect(fetchMonthlyRoster("2026-10")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
    });
  });

  it("throws NOT_CONFIGURED when the API base URL is missing", async () => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;

    await expect(fetchMonthlyRoster("2026-10")).rejects.toMatchObject({
      code: "NOT_CONFIGURED",
      status: 0,
    });
  });
});
