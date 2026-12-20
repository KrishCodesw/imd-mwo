import { execFileSync } from "node:child_process";
import { describe, it, beforeAll, afterAll, expect } from "vitest";
import { PrismaClient } from "@prisma/client";
import { buildApp } from "../src/app.js";
import { testConfig } from "./test-config.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integration = describe.skipIf(!testDatabaseUrl);
const config = testConfig();

const MONTH = "2026-08";
let prisma: PrismaClient | undefined;
let app: ReturnType<typeof buildApp> | undefined;
let adminHeaders: { authorization: string };
let employeeHeaders: { authorization: string };

const entries: Record<string, string> = {};
let approvedCoverId = "";
let coverChangeIds: [string, string] = ["", ""];

integration("cover, swap and cancellation ledger PostgreSQL integration", () => {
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
    const monthStart = new Date("2026-08-01T00:00:00.000Z");
    const monthEnd = new Date("2026-09-01T00:00:00.000Z");
    await prisma.dutyChange.deleteMany({
      where: { legs: { some: { vacatedDate: { gte: monthStart, lt: monthEnd } } } },
    });
    await prisma.leaveRequest.deleteMany({
      where: { date: { gte: monthStart, lt: monthEnd } },
    });
    await prisma.rosterEntry.deleteMany({
      where: { date: { gte: monthStart, lt: monthEnd } },
    });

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
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  async function createEntry(key: string, staffId: string, date: string, duty: string) {
    const response = await app!.inject({
      method: "POST",
      url: `/api/rosters/${MONTH}/entries`,
      headers: adminHeaders,
      payload: { staff_id: staffId, date, location: "MWO", duty },
    });
    expect(response.statusCode, response.body).toBe(201);
    entries[key] = response.json().entry.id as string;
  }

  async function propose(payload: Record<string, unknown>) {
    return app!.inject({
      method: "POST",
      url: "/api/duty-changes",
      headers: adminHeaders,
      payload,
    });
  }

  it("prepares roster entries for cover, swap and cancellation cases", async () => {
    await createEntry("aartiCover", "aarti-thakur", "2026-08-10", "E");
    await createEntry("amitTarget", "amit-kumar", "2026-08-11", "M");
    await createEntry("sunilTarget", "sunil-patel", "2026-08-12", "E");
    await createEntry("vinodCancel", "vinod-naik", "2026-08-13", "M");
    await createEntry("vinodBusy", "vinod-naik", "2026-08-11", "E");
    await createEntry("manojLeaveTarget", "manoj-ingulkar", "2026-08-16", "M");
    await createEntry("aartiReciprocal", "aarti-thakur", "2026-08-20", "N");
    await createEntry("amitReciprocal", "amit-kumar", "2026-08-21", "N");
  });

  it("proposes a cover without changing the roster, then approves it", async () => {
    const proposed = await propose({
      kind: "cover",
      reason: "Aarti is on approved leave",
      legs: [{
        vacated_entry_id: entries.aartiCover,
        covering_staff_id: "amit-kumar",
      }],
    });
    expect(proposed.statusCode, proposed.body).toBe(201);
    const change = proposed.json().change;
    expect(change).toMatchObject({
      kind: "cover",
      status: "proposed",
      reason: "Aarti is on approved leave",
      decisions: [expect.objectContaining({ from_status: null, to_status: "proposed" })],
    });
    expect(change.legs[0]).toMatchObject({
      vacated_staff_id: "aarti-thakur",
      vacated_date: "2026-08-10",
      vacated_duty: "E",
      covering_staff_id: "amit-kumar",
      covering_duty: "E",
    });

    const beforeApproval = await app!.inject({
      method: "GET",
      url: `/api/rosters/${MONTH}`,
      headers: adminHeaders,
    });
    const beforeEntries = beforeApproval.json().days
      .filter((day: { date: string }) => day.date === "2026-08-10")
      .flatMap((day: { entries: unknown[] }) => day.entries);
    expect(beforeEntries).toHaveLength(1);
    expect(beforeEntries[0]).toMatchObject({ staff_id: "aarti-thakur", source: "override" });

    const duplicate = await propose({
      kind: "cover",
      reason: "Second open change",
      legs: [{ vacated_entry_id: entries.aartiCover, covering_staff_id: "sunil-patel" }],
    });
    expect(duplicate.statusCode, duplicate.body).toBe(409);
    expect(duplicate.json().error.code).toBe("DUTY_CHANGE_CONFLICT");

    const approved = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${change.id}/approve`,
      headers: adminHeaders,
      payload: { reason: "Checked availability" },
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(approved.json().change).toMatchObject({
      status: "approved",
      decision_reason: "Checked availability",
    });
    expect(approved.json().change.legs[0].cover_entry_id).toBeTruthy();
    approvedCoverId = change.id;

    const afterApproval = await app!.inject({
      method: "GET",
      url: `/api/rosters/${MONTH}`,
      headers: adminHeaders,
    });
    const afterEntries = afterApproval.json().days
      .filter((day: { date: string }) => day.date === "2026-08-10")
      .flatMap((day: { entries: Array<{ staff_id: string; source: string; duty: string }> }) => day.entries);
    expect(afterEntries).toEqual([
      expect.objectContaining({ staff_id: "amit-kumar", source: "cover", duty: "E" }),
    ]);

    const cancelledEntry = await app!.inject({
      method: "PATCH",
      url: `/api/rosters/${MONTH}/entries/${entries.aartiCover}`,
      headers: adminHeaders,
      payload: { duty: "M" },
    });
    expect(cancelledEntry.statusCode).toBe(409);
    expect(cancelledEntry.json().error.code).toBe("ROSTER_ENTRY_CANCELLED");
  });

  it("shows approved cover and cancelled rows on the duty sheet without blanket warnings", async () => {
    const response = await app!.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: adminHeaders,
      payload: { month: MONTH, sheet_date: "2026-08-09", dates: ["2026-08-10"] },
    });
    expect(response.statusCode, response.body).toBe(201);
    const sheet = response.json().sheet;
    const rows = sheet.rows as Array<{
      name: string;
      kind: string;
      remark: string;
      duty: string;
    }>;
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Amit Kumar",
      kind: "cover",
      duty: "E",
      remark: "In place of E of 10-08-2026 — Aarti is on approved leave",
    }));
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Aarti Thakur",
      kind: "cancelled",
      duty: "E",
      remark: "Cancelled",
    }));
    const warningCodes = (sheet.warnings as Array<{ code: string }>).map((warning) => warning.code);
    expect(warningCodes).not.toContain("CANCELLED_ROWS_UNAVAILABLE");
    expect(warningCodes).not.toContain("COVER_REMARKS_UNAVAILABLE");
  });

  it("blocks a cover when the covering staff member is already assigned", async () => {
    const response = await propose({
      kind: "cover",
      reason: "Already assigned",
      legs: [{ vacated_entry_id: entries.amitTarget, covering_staff_id: "vinod-naik" }],
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error.code).toBe("COVERING_STAFF_ALREADY_ASSIGNED");
  });

  it("rejects a proposal and cancels a proposed change without touching the roster", async () => {
    const rejected = await propose({
      kind: "cover",
      reason: "Will be rejected",
      legs: [{ vacated_entry_id: entries.sunilTarget, covering_staff_id: "amit-kumar" }],
    });
    expect(rejected.statusCode, rejected.body).toBe(201);
    const rejectedId = rejected.json().change.id as string;
    const rejectResponse = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${rejectedId}/reject`,
      headers: adminHeaders,
      payload: { reason: "Not needed" },
    });
    expect(rejectResponse.statusCode, rejectResponse.body).toBe(200);
    expect(rejectResponse.json().change.status).toBe("rejected");
    expect(rejectResponse.json().change.decisions).toHaveLength(2);

    const proposed = await propose({
      kind: "cover",
      reason: "Will be cancelled",
      legs: [{ vacated_entry_id: entries.sunilTarget, covering_staff_id: "amit-kumar" }],
    });
    expect(proposed.statusCode, proposed.body).toBe(201);
    const cancelResponse = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${proposed.json().change.id}/cancel`,
      headers: adminHeaders,
      payload: { reason: "Withdrawn" },
    });
    expect(cancelResponse.statusCode, cancelResponse.body).toBe(200);
    expect(cancelResponse.json().change.status).toBe("cancelled");

    const roster = await app!.inject({
      method: "GET",
      url: `/api/rosters/${MONTH}`,
      headers: adminHeaders,
    });
    const sunilEntries = roster.json().days
      .flatMap((day: { entries: Array<{ staff_id: string; source: string }> }) => day.entries)
      .filter((entry: { staff_id: string }) => entry.staff_id === "sunil-patel");
    expect(sunilEntries).toEqual([expect.objectContaining({ staff_id: "sunil-patel", source: "override" })]);
  });

  it("approves a two-leg reciprocal swap atomically", async () => {
    const proposed = await propose({
      kind: "swap",
      reason: "Night duties exchanged",
      legs: [
        {
          vacated_entry_id: entries.amitTarget,
          covering_staff_id: "sunil-patel",
        },
        {
          vacated_entry_id: entries.sunilTarget,
          covering_staff_id: "amit-kumar",
        },
      ],
    });
    expect(proposed.statusCode, proposed.body).toBe(201);
    const approved = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${proposed.json().change.id}/approve`,
      headers: adminHeaders,
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(approved.json().change.status).toBe("approved");
    expect(approved.json().change.legs).toHaveLength(2);
    expect(approved.json().change.legs.every((leg: { cover_entry_id: string }) => Boolean(leg.cover_entry_id))).toBe(true);

    const sheet = await app!.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: adminHeaders,
      payload: {
        month: MONTH,
        sheet_date: "2026-08-09",
        dates: ["2026-08-11", "2026-08-12"],
      },
    });
    expect(sheet.statusCode, sheet.body).toBe(201);
    const rows = sheet.json().sheet.rows as Array<{ name: string; kind: string; remark: string }>;
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Sunil Patel",
      kind: "cover",
      remark: "In place of M of 11-08-2026 — Night duties exchanged",
    }));
    expect(rows).toContainEqual(expect.objectContaining({
      name: "Amit Kumar",
      kind: "cover",
      remark: "In place of E of 12-08-2026 — Night duties exchanged",
    }));
  });

  it("approves a cancellation and emits a cancelled row", async () => {
    const proposed = await propose({
      kind: "cancellation",
      reason: "Duty called off",
      legs: [{ vacated_entry_id: entries.vinodCancel }],
    });
    expect(proposed.statusCode, proposed.body).toBe(201);
    const approved = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${proposed.json().change.id}/approve`,
      headers: adminHeaders,
    });
    expect(approved.statusCode, approved.body).toBe(200);
    expect(approved.json().change.legs[0].cover_entry_id).toBeNull();

    const sheet = await app!.inject({
      method: "POST",
      url: "/api/sheets/generate",
      headers: adminHeaders,
      payload: { month: MONTH, sheet_date: "2026-08-09", dates: ["2026-08-13"] },
    });
    expect(sheet.statusCode, sheet.body).toBe(201);
    expect(sheet.json().sheet.rows).toContainEqual(expect.objectContaining({
      name: "Vinod Naik",
      kind: "cancelled",
      remark: "Cancelled",
    }));
  });

  it("blocks a cover when the covering staff member has approved leave", async () => {
    const created = await app!.inject({
      method: "POST",
      url: "/api/leave",
      headers: adminHeaders,
      payload: { staff_id: "ajit-kavatkar", date: "2026-08-16", type: "Casual Leave" },
    });
    expect(created.statusCode, created.body).toBe(201);
    const leaveId = created.json().leave.id as string;
    await app!.inject({ method: "POST", url: `/api/leave/${leaveId}/submit`, headers: adminHeaders });
    const approved = await app!.inject({
      method: "POST",
      url: `/api/leave/${leaveId}/approve`,
      headers: adminHeaders,
    });
    expect(approved.statusCode, approved.body).toBe(200);

    const response = await propose({
      kind: "cover",
      reason: "Leave conflict",
      legs: [{ vacated_entry_id: entries.manojLeaveTarget, covering_staff_id: "ajit-kavatkar" }],
    });
    expect(response.statusCode, response.body).toBe(409);
    expect(response.json().error.code).toBe("COVERING_STAFF_ON_LEAVE");
  });

  it("detects reciprocal approved covers as a swap pattern", async () => {
    const first = await propose({
      kind: "cover",
      reason: "First reciprocal cover",
      legs: [{ vacated_entry_id: entries.aartiReciprocal, covering_staff_id: "amit-kumar" }],
    });
    expect(first.statusCode, first.body).toBe(201);
    const firstApproved = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${first.json().change.id}/approve`,
      headers: adminHeaders,
    });
    expect(firstApproved.statusCode, firstApproved.body).toBe(200);

    const second = await propose({
      kind: "cover",
      reason: "Second reciprocal cover",
      legs: [{ vacated_entry_id: entries.amitReciprocal, covering_staff_id: "aarti-thakur" }],
    });
    expect(second.statusCode, second.body).toBe(201);
    const secondApproved = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${second.json().change.id}/approve`,
      headers: adminHeaders,
    });
    expect(secondApproved.statusCode, secondApproved.body).toBe(200);
    coverChangeIds = [first.json().change.id, second.json().change.id];

    const list = await app!.inject({
      method: "GET",
      url: `/api/duty-changes?month=${MONTH}&detect_swaps=true`,
      headers: adminHeaders,
    });
    expect(list.statusCode, list.body).toBe(200);
    const detected = list.json().detected_swaps as Array<{
      change_ids: [string, string];
      summary: string;
    }>;
    expect(detected).toContainEqual(expect.objectContaining({
      change_ids: expect.arrayContaining(coverChangeIds),
      summary: expect.stringContaining("covered"),
    }));
  });

  it("cancels an approved change, restores the original duty and keeps history", async () => {
    const response = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${approvedCoverId}/cancel`,
      headers: adminHeaders,
      payload: { reason: "Cover no longer needed" },
    });
    expect(response.statusCode, response.body).toBe(200);
    const change = response.json().change;
    expect(change.status).toBe("cancelled");
    expect(change.decisions.map((decision: { to_status: string }) => decision.to_status))
      .toEqual(["proposed", "approved", "cancelled"]);

    const roster = await app!.inject({
      method: "GET",
      url: `/api/rosters/${MONTH}`,
      headers: adminHeaders,
    });
    const entriesOnDate = roster.json().days
      .filter((day: { date: string }) => day.date === "2026-08-10")
      .flatMap((day: { entries: Array<{ staff_id: string; source: string }> }) => day.entries);
    expect(entriesOnDate).toEqual([
      expect.objectContaining({ staff_id: "aarti-thakur", source: "override" }),
    ]);

    const history = await app!.inject({
      method: "GET",
      url: `/api/duty-changes/${approvedCoverId}`,
      headers: adminHeaders,
    });
    expect(history.statusCode).toBe(200);
    expect(history.json().change.decisions).toHaveLength(3);
  });

  it("records ledger decisions in the audit history", async () => {
    const response = await app!.inject({
      method: "GET",
      url: `/api/audit/events?month=${MONTH}&target_type=duty_change`,
      headers: adminHeaders,
    });
    expect(response.statusCode, response.body).toBe(200);
    const actions = (response.json().events as Array<{ action: string }>).map((event) => event.action);
    expect(actions).toEqual(expect.arrayContaining([
      "duty_change_proposed",
      "duty_change_approved",
      "duty_change_rejected",
      "duty_change_cancelled",
    ]));
  });

  it("refuses ledger access to an employee", async () => {
    const list = await app!.inject({
      method: "GET",
      url: `/api/duty-changes?month=${MONTH}`,
      headers: employeeHeaders,
    });
    expect(list.statusCode).toBe(403);
    const employeeWrite = await app!.inject({
      method: "POST",
      url: "/api/duty-changes",
      headers: employeeHeaders,
      payload: {
        kind: "cancellation",
        reason: "Employee attempt",
        legs: [{ vacated_entry_id: entries.vinodBusy }],
      },
    });
    expect(employeeWrite.statusCode).toBe(403);
    const employeeApprove = await app!.inject({
      method: "POST",
      url: `/api/duty-changes/${approvedCoverId}/approve`,
      headers: employeeHeaders,
    });
    expect(employeeApprove.statusCode).toBe(403);
  });
});
