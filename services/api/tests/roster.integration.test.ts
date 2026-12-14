import { execFileSync } from "node:child_process";
import { describe, it, beforeAll, afterAll, expect } from "vitest";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "../src/app.js";
import { testConfig } from "./test-config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!testDatabaseUrl);
const config = testConfig();

let prisma: PrismaClient | undefined;
let app: ReturnType<typeof buildApp> | undefined;
let runSeed: (() => void) | undefined;
let adminHeaders: { authorization: string };
let employeeHeaders: { authorization: string };

integration("roster API PostgreSQL integration", () => {
  beforeAll(async () => {
    const databaseName = new URL(testDatabaseUrl!).pathname.slice(1);
    if (!/(^|[_-])test($|[_-])/i.test(databaseName)) {
      throw new Error("TEST_DATABASE_URL must use a database name that contains a separate 'test' segment.");
    }

    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.SEED_ADMIN_EMAIL = "admin@test.local";
    process.env.SEED_ADMIN_PASSWORD = "test-admin-password";
    process.env.SEED_EMPLOYEE_EMAIL = "employee@test.local";
    process.env.SEED_EMPLOYEE_PASSWORD = "test-employee-password";
    process.env.SEED_EMPLOYEE_STAFF_ID = "aarti-thakur";
    const repoRoot = new URL("../../..", import.meta.url);
    const npmCli = process.env.npm_execpath;
    if (!npmCli) throw new Error("Run integration tests through npm so npm_execpath is available.");
    const runWorkspaceScript = (script: string) => execFileSync(
      process.execPath,
      [npmCli, "run", script, "--workspace", "@imd-mwo/api"],
      {
        cwd: repoRoot,
        env: { ...process.env, DATABASE_URL: testDatabaseUrl },
        stdio: "inherit",
      },
    );

    // Resolve any previously failed migration so deploy can proceed cleanly
    try {
      runWorkspaceScript('prisma:migrate:resolve');
    } catch {
      // Ignore if no failed migration to resolve
    }

    runWorkspaceScript("prisma:migrate:deploy");
    runSeed = () => runWorkspaceScript("db:seed");
    runSeed();

    prisma = new PrismaClient();
    app = buildApp({ prisma, config });
    await app.ready();

    const login = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "admin@test.local", password: "test-admin-password" },
    });
    if (login.statusCode !== 200) throw new Error("Admin login for integration tests failed: " + login.body);
    adminHeaders = { authorization: "Bearer " + login.json().access_token };

    const employeeLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "employee@test.local", password: "test-employee-password" },
    });
    if (employeeLogin.statusCode !== 200) {
      throw new Error("Employee login for integration tests failed: " + employeeLogin.body);
    }
    employeeHeaders = { authorization: "Bearer " + employeeLogin.json().access_token };
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("rejects unauthenticated roster reads", async () => {
    const response = await app!.inject({
      method: "GET",
      url: "/api/rosters/2026-10",
    });
    expect(response.statusCode).toBe(401);
  });

  it("reads seeded rosters by month and staff and preserves same-day cover duties", async () => {
    const api = app!;
    const db = prisma!;
    const monthResponse = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10",
      headers: adminHeaders,
    });
    expect(monthResponse.statusCode).toBe(200);

    const october30 = monthResponse.json().days
      .filter((day: { date: string }) => day.date === "2026-10-30");
    const avinashCoverEntries = october30
      .flatMap((day: { entries: Array<{ staff_id: string; duty: string; source: string }> }) => day.entries)
      .filter((entry: { staff_id: string; duty: string; source: string }) =>
        entry.staff_id === "avinash-sarvekar" && entry.source === "cover");

    expect(avinashCoverEntries.map((entry: { duty: string }) => entry.duty).sort()).toEqual(["M", "N"]);

    const countBeforeReseed = await db.rosterEntry.count({
      where: {
        staffId: "avinash-sarvekar",
        date: new Date("2026-10-30T00:00:00.000Z"),
        location: "MWO",
        source: "cover",
      },
    });
    runSeed!();
    const coverCount = await db.rosterEntry.count({
      where: {
        staffId: "avinash-sarvekar",
        date: new Date("2026-10-30T00:00:00.000Z"),
        location: "MWO",
        source: "cover",
      },
    });
    expect(countBeforeReseed).toBe(2);
    expect(coverCount).toBe(countBeforeReseed);

    const staffResponse = await api.inject({
      method: "GET",
      url: "/api/staff/avinash-sarvekar/roster?month=2026-10",
      headers: adminHeaders,
    });
    expect(staffResponse.statusCode).toBe(200);
    const staffEntries = staffResponse.json().days
      .filter((day: { date: string }) => day.date === "2026-10-30")
      .flatMap((day: { entries: Array<{ id: string; duty: string }> }) => day.entries);
    expect(staffEntries.filter((entry: { duty: string }) => ["M", "N"].includes(entry.duty))).toHaveLength(2);
    expect(staffEntries.every((entry: { id: string }) => Boolean(entry.id))).toBe(true);
  });

  it("exports the roster month as one worksheet per location", async () => {
    const api = app!;
    const roster = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10",
      headers: adminHeaders,
    });
    expect(roster.statusCode).toBe(200);

    const response = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10/export.xlsx",
      headers: adminHeaders,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("spreadsheetml.sheet");
    expect(response.headers["content-disposition"]).toContain("duty-roster-2026-10.xlsx");
    expect(Buffer.isBuffer(response.rawPayload)).toBe(true);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(response.rawPayload as unknown as ArrayBuffer);
    expect(workbook.worksheets.map((sheet) => sheet.name).sort()).toEqual(["Juhu", "MWO"]);

    const dayLabel = (date: string) =>
      date.slice(8, 10) + " "
      + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][
        new Date(date + "T00:00:00.000Z").getUTCDay()
      ];
    const headerRow = 2;
    const staffName = (sheet: ExcelJS.Worksheet, row: number) =>
      String(sheet.getCell(row, 1).value ?? "");

    // Every duty recorded by the roster API for October must appear in the
    // workbook, in the worksheet and cell the grid layout implies.
    const days = roster.json().days as Array<{
      date: string;
      location: string;
      entries: Array<{ name: string; duty: string }>;
    }>;
    let checkedCells = 0;
    for (const day of days) {
      const sheet = workbook.getWorksheet(day.location);
      expect(sheet, "missing worksheet for " + day.location).toBeTruthy();
      expect(String(sheet!.getCell(headerRow, 4 + Number(day.date.slice(8, 10)) - 1).value))
        .toBe(dayLabel(day.date));

      for (const entry of day.entries) {
        const row = Array.from({ length: sheet!.rowCount - headerRow }, (_unused, index) => headerRow + index + 1)
          .find((candidate) => staffName(sheet!, candidate) === entry.name);
        expect(row, "missing row for " + entry.name).toBeTruthy();
        const cell = String(sheet!.getCell(row!, 4 + Number(day.date.slice(8, 10)) - 1).value ?? "");
        expect(cell.split(" / ")).toContain(entry.duty);
        checkedCells += 1;
      }
    }
    expect(checkedCells).toBeGreaterThan(0);
  });

  it("lets an employee export the roster but rejects an invalid month", async () => {
    const api = app!;

    const employeeExport = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10/export.xlsx",
      headers: employeeHeaders,
    });
    expect(employeeExport.statusCode).toBe(200);

    const invalid = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-13/export.xlsx",
      headers: adminHeaders,
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");

    const anonymous = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10/export.xlsx",
    });
    expect(anonymous.statusCode).toBe(401);
  });

  it("lets an employee read rosters but rejects roster writes", async () => {
    const api = app!;

    const monthRead = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-10",
      headers: employeeHeaders,
    });
    expect(monthRead.statusCode).toBe(200);

    const ownStaffRead = await api.inject({
      method: "GET",
      url: "/api/staff/aarti-thakur/roster?month=2026-10",
      headers: employeeHeaders,
    });
    expect(ownStaffRead.statusCode).toBe(200);

    const otherStaffRead = await api.inject({
      method: "GET",
      url: "/api/staff/avinash-sarvekar/roster?month=2026-10",
      headers: employeeHeaders,
    });
    expect(otherStaffRead.statusCode).toBe(403);

    const create = await api.inject({
      method: "POST",
      url: "/api/rosters/2026-10/entries",
      headers: employeeHeaders,
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-10-30",
        location: "MWO",
        duty: "M",
      },
    });
    expect(create.statusCode).toBe(403);
    expect(create.json().error.code).toBe("FORBIDDEN");

    const update = await api.inject({
      method: "PATCH",
      url: "/api/rosters/2026-10/entries/entry-1",
      headers: employeeHeaders,
      payload: { duty: "N" },
    });
    expect(update.statusCode).toBe(403);

    const remove = await api.inject({
      method: "DELETE",
      url: "/api/rosters/2026-10/entries/entry-1",
      headers: employeeHeaders,
    });
    expect(remove.statusCode).toBe(403);
  });

  it("persists create, update, and delete operations", async () => {
    const api = app!;
    const db = prisma!;
    await db.rosterEntry.deleteMany({
      where: {
        staffId: "aarti-thakur",
        date: new Date("2026-12-17T00:00:00.000Z"),
        duty: { in: ["TEST", "UPDATED"] },
      },
    });

    const createResponse = await api.inject({
      method: "POST",
      url: "/api/rosters/2026-12/entries",
      headers: adminHeaders,
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-17",
        location: "Juhu",
        duty: "TEST",
      },
    });
    expect(createResponse.statusCode).toBe(201);
    const entryId = createResponse.json().entry.id as string;
    expect(await db.rosterEntry.findUnique({ where: { id: entryId } })).not.toBeNull();

    const updateResponse = await api.inject({
      method: "PATCH",
      url: `/api/rosters/2026-12/entries/${entryId}`,
      headers: adminHeaders,
      payload: { duty: "UPDATED" },
    });
    expect(updateResponse.statusCode).toBe(200);
    expect((await db.rosterEntry.findUnique({ where: { id: entryId } }))?.duty).toBe("UPDATED");

    const deleteResponse = await api.inject({
      method: "DELETE",
      url: `/api/rosters/2026-12/entries/${entryId}`,
      headers: adminHeaders,
    });
    expect(deleteResponse.statusCode).toBe(204);
    expect(await db.rosterEntry.findUnique({ where: { id: entryId } })).toBeNull();
  });

  it("returns the documented 400 and 404 responses against PostgreSQL", async () => {
    const api = app!;
    const invalidResponse = await api.inject({
      method: "GET",
      url: "/api/rosters/2026-13",
      headers: adminHeaders,
    });
    expect(invalidResponse.statusCode).toBe(400);
    expect(invalidResponse.json().error.code).toBe("VALIDATION_ERROR");
    expect(invalidResponse.json().error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: expect.any(String), message: expect.any(String) })]),
    );

    const missingStaffResponse = await api.inject({
      method: "GET",
      url: "/api/staff/not-a-real-staff-member/roster?month=2026-10",
      headers: adminHeaders,
    });
    expect(missingStaffResponse.statusCode).toBe(404);
    expect(missingStaffResponse.json().error.code).toBe("STAFF_NOT_FOUND");
  });
});
