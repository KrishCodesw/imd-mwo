import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";

const staff = {
  id: "aarti-thakur",
  name: "Aarti Thakur",
  designation: "Meteorologist-A",
  groupName: "Meteorologist",
  active: true,
};

function makePrisma() {
  return {
    staff: {
      findUnique: vi.fn().mockResolvedValue(staff),
    },
    rosterEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
        ...data,
        id: "entry-1",
        date: data.date,
        source: "override",
        staff,
      })),
      update: vi.fn(),
      delete: vi.fn(),
    },
    $disconnect: vi.fn(),
  } as unknown as PrismaClient;
}

describe("roster API", () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("returns an empty month in the roster contract shape", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma });

    const response = await app.inject({ method: "GET", url: "/api/rosters/2026-11" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ month: "2026-11", days: [] });
    expect(prisma.rosterEntry.findMany).toHaveBeenCalledOnce();
  });

  it("rejects an invalid month", async () => {
    app = buildApp({ prisma: makePrisma() });

    const response = await app.inject({ method: "GET", url: "/api/rosters/2026-13" });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects an entry outside the requested month", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-11/entries",
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-01",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("DATE_OUTSIDE_MONTH");
    expect(prisma.rosterEntry.create).not.toHaveBeenCalled();
  });

  it("creates an override after validating the staff member and date", async () => {
    const prisma = makePrisma();
    app = buildApp({ prisma });

    const response = await app.inject({
      method: "POST",
      url: "/api/rosters/2026-11/entries",
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-11-12",
        location: "MWO",
        duty: "M",
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json().entry).toMatchObject({
      staff_id: "aarti-thakur",
      date: "2026-11-12",
      location: "MWO",
      duty: "M",
      source: "override",
    });
    expect(prisma.rosterEntry.create).toHaveBeenCalledOnce();
  });

  it("returns 404 when a staff member does not exist", async () => {
    const prisma = makePrisma();
    vi.mocked(prisma.staff.findUnique).mockResolvedValueOnce(null);
    app = buildApp({ prisma });

    const response = await app.inject({
      method: "GET",
      url: "/api/staff/unknown/roster?month=2026-11",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("STAFF_NOT_FOUND");
  });
});
