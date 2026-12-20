import { execFileSync } from "node:child_process";
import { describe, it, beforeAll, afterAll, expect } from "vitest";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "../src/app.js";
import { testConfig } from "./test-config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!testDatabaseUrl);
const config = testConfig();

// A month and duty date that the seed files do not use, so the assertions are
// independent of the sample duty arrangement rows. The sample data itself
// produces a DUPLICATE_DUTY failure in 2026-10, which would reject every roster
// write for that month.
const DUTY_DATE = "2026-09-15";
const MONTH = "2026-09";

let prisma: PrismaClient | undefined;
let app: ReturnType<typeof buildApp> | undefined;
let adminHeaders: { authorization: string };
let employeeHeaders: { authorization: string };
let createdSheetId = "";

integration("duty arrangement sheet and audit history integration", () => {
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

    runWorkspaceScript("prisma:migrate:deploy");
    runWorkspaceScript("db:seed");

    prisma = new PrismaClient();
    // Keep the test repeatable against a database that already holds earlier runs.
    const testDate = new Date(DUTY_DATE + "T00:00:00.000Z");
    await prisma.rosterEntry.deleteMany({ where: { date: testDate } });
    await prisma.leaveRequest.deleteMany({ where: { date: testDate } });
    await prisma.generatedSheet.deleteMany({ where: { month: MONTH } });
    app = buildApp({ prisma, config });
    await app.ready();

    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "admin@test.local", password: "test-admin-password" },
    });
    if (adminLogin.statusCode !== 200) throw new Error("Admin login failed: " + adminLogin.body);
    adminHeaders = { authorization: "Bearer " + adminLogin.json().access_token };

    const employeeLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      payload: { email: "employee@test.local", password: "test-employee-password" },
    });
    if (employeeLogin.statusCode !== 200) throw new Error("Employee login failed: " + employeeLogin.body);
    employeeHeaders = { authorization: "Bearer " + employeeLogin.json().access_token };
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  async function createRosterEntry(staffId: string, duty: string) {
    const response = await app!.inject({
      method: "POST",
      url: "/api/rosters/" + MONTH + "/entries",
      headers: adminHeaders,
      payload: { staff_id: staffId, date: DUTY_DATE, location: "MWO", duty },
    });
    expect(response.statusCode, response.body).toBe(201);
  }

  it("prepares one roster entry and one approved leave request for the duty date", async () => {
    await createRosterEntry("aarti-thakur", "E");
    await createRosterEntry("amit-kumar", "M");

    const created = await app!.inject({
      method: "POST",
      url: "/api/leave",
      headers: adminHeaders,
      payload: { staff_id: "amit-kumar", date: DUTY_DATE, type: "Casual Leave" },
    });
    expect(created.statusCode, created.body).toBe(201);
    const leaveId = created.json().leave.id as string;

    const submitted = await app!.inject({
      method: "POST",
      url: "/api/leave/" + leaveId + "/submit",
      headers: adminHeaders,
    });
    expect(submitted.statusCode, submitted.body).toBe(200);

    const approved = await app!.inject({
      method: "POST",
      url: "/api/leave/" + leaveId + "/approve",
      headers: adminHeaders,
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(approved.json().leave.status).toBe("approved");
    expect(approved.json().leave.vacated_duty).toBe("M");
  });

  it("records the roster submission as the approval event", async () => {
    const response = await app!.inject({
      method: "POST",
      url: "/api/rosters/" + MONTH + "/submissions",
      headers: adminHeaders,
      payload: { note: "Integration test submission" },
    });

    expect(response.statusCode, response.body).toBe(200);
    const submission = response.json().submission;
    expect(submission.month).toBe(MONTH);
    expect(submission.submitted_by).toBe("admin@test.local");
    expect(submission.entry_count).toBeGreaterThan(0);
    expect(submission.audit_event_id).toBeTruthy();
  });

  it("generates a sheet from the approved roster and leave", async () => {
    const response = await app!.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: adminHeaders,
      payload: { month: MONTH, sheet_date: "2026-09-14", dates: [DUTY_DATE] },
    });

    expect(response.statusCode, response.body).toBe(201);
    const sheet = response.json().sheet;
    createdSheetId = sheet.sheet_id;
    expect(sheet.month).toBe(MONTH);
    expect(sheet.sheet_date).toBe("2026-09-14");

    const rows = sheet.rows as Array<{ name: string; kind: string; duty: string; leave_type: string | null }>;
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Aarti Thakur",
      kind: "roster",
      duty: "E",
      leave_type: null,
    }));
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Amit Kumar",
      kind: "leave",
      duty: "M",
      leave_type: "Casual Leave",
    }));

    const warningCodes = (sheet.warnings as Array<{ code: string }>).map((warning) => warning.code);
    expect(warningCodes).not.toContain("CANCELLED_ROWS_UNAVAILABLE");
  });

  it("reads back the same sheet", async () => {
    const response = await app!.inject({
      method: "GET",
      url: "/api/sheets/" + createdSheetId,
      headers: adminHeaders,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().sheet.rows).toHaveLength(2);
  });

  it("renders the sheet as printable HTML", async () => {
    const response = await app!.inject({
      method: "GET",
      url: "/api/sheets/" + createdSheetId + "/print",
      headers: adminHeaders,
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("text/html");
    expect(response.body).toContain("Aarti Thakur");
    expect(response.body).toContain("Casual Leave");
    expect(response.body).not.toContain("For Head");
  });

  it("returns one history with roster, sheet and leave events", async () => {
    const response = await app!.inject({
      method: "GET",
      url: "/api/audit/events?month=" + MONTH,
      headers: adminHeaders,
    });

    expect(response.statusCode, response.body).toBe(200);
    const events = response.json().events as Array<{ action: string; source: string; target_type: string }>;
    const actions = events.map((event) => event.action);
    expect(actions).toContain("roster_submitted");
    expect(actions).toContain("sheet_generated");
    expect(actions).toContain("roster_entry_created");
    expect(actions).toContain("leave_approved");
    expect(events.some((event) => event.source === "leave_decision")).toBe(true);
    expect(events.some((event) => event.source === "api")).toBe(true);
  });

  it("rejects an update or delete of an audit row", async () => {
    await expect(
      prisma!.$executeRawUnsafe("UPDATE audit_events SET reason = 'tampered'"),
    ).rejects.toThrow(/append-only/);

    await expect(
      prisma!.$executeRawUnsafe("DELETE FROM audit_events"),
    ).rejects.toThrow(/append-only/);
  });

  it("refuses sheet generation for an employee", async () => {
    const response = await app!.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: employeeHeaders,
      payload: { month: MONTH },
    });

    expect(response.statusCode).toBe(403);
  });
});
