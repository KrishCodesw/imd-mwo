import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createAbortController,
  fetchMonthlyRoster,
} from "@/lib/api/client";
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

function mockFetch(response: Response): void {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = BASE_URL;
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.NEXT_PUBLIC_API_BASE_URL;
});

describe("fetchMonthlyRoster", () => {
  it("returns the parsed monthly roster for a successful response", async () => {
    mockFetch(
      new Response(JSON.stringify(rosterBody), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const result = await fetchMonthlyRoster("2026-10");

    expect(fetch).toHaveBeenCalledWith(
      `${BASE_URL}/api/rosters/2026-10`,
      expect.anything(),
    );
    expect(result).toEqual(rosterBody);
  });

  it("returns an empty month when the roster has no days", async () => {
    mockFetch(
      new Response(JSON.stringify({ month: "2026-11", days: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const result = await fetchMonthlyRoster("2026-11");

    expect(result).toEqual({ month: "2026-11", days: [] });
  });

  it("passes an abort signal to fetch", async () => {
    mockFetch(
      new Response(JSON.stringify(rosterBody), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const controller = createAbortController();

    await fetchMonthlyRoster("2026-10", controller.signal);

    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it("throws an ApiError with the API error envelope on validation error", async () => {
    mockFetch(
      new Response(
        JSON.stringify({
          error: {
            code: "VALIDATION_ERROR",
            message: "The request is not valid.",
            details: [{ path: "month", message: "month must use YYYY-MM" }],
          },
        }),
        {
          status: 400,
          headers: { "content-type": "application/json" },
        },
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
      new Response(
        JSON.stringify({
          error: { code: "INTERNAL_ERROR", message: "Database unavailable" },
        }),
        {
          status: 500,
          headers: { "content-type": "application/json" },
        },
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
