import { execFileSync } from "node:child_process";
import { describe, it, beforeAll, afterAll, expect } from "vitest";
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

integration("leave API PostgreSQL integration", () => {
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
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it("seeds the 5 sample leave types", async () => {
    const api = app!;
    const response = await api.inject({
      method: "GET",
      url: "/api/leave/types",
      headers: adminHeaders,
    });
    expect(response.statusCode).toBe(200);
    const types = response.json().types;
    const codes = types.map((t: { code: string }) => t.code);
    expect(codes).toContain("Casual Leave");
    expect(codes).toContain("Earned Leave");
    expect(codes).toContain("Paternity Leave");
    expect(codes).toContain("Restricted Holiday");
    expect(codes).toContain("Compensatory Leave");
    types.forEach((t: { isSample: boolean }) => {
      expect(t.isSample).toBe(true);
    });
  });

  it("creates, submits, approves, and cancels leave end-to-end", async () => {
    const api = app!;
    const db = prisma!;

    // Create draft leave
    const create = await api.inject({
      method: "POST",
      url: "/api/leave",
      headers: adminHeaders,
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-17",
        type: "Casual Leave",
        remarks: "Integration test leave",
      },
    });
    expect(create.statusCode).toBe(201);
    expect(create.json().leave.status).toBe("draft");
    const leaveId = create.json().leave.id;

    // Submit the draft
    const submit = await api.inject({
      method: "POST",
      url: `/api/leave/${leaveId}/submit`,
      headers: adminHeaders,
    });
    expect(submit.statusCode).toBe(200);
    expect(submit.json().leave.status).toBe("pending");

    // Approve the leave
    const approve = await api.inject({
      method: "POST",
      url: `/api/leave/${leaveId}/approve`,
      headers: adminHeaders,
    });
    expect(approve.statusCode).toBe(200);
    expect(approve.json().leave.status).toBe("approved");
    expect(approve.json().leave.vacated_duty).toBeNull(); // no roster entry on this date

    // Verify the leave is in the blocks endpoint
    const blocks = await api.inject({
      method: "GET",
      url: "/api/leave/blocks?month=2026-12",
      headers: adminHeaders,
    });
    expect(blocks.statusCode).toBe(200);
    const block = (blocks.json().blocks as { staff_id: string; date: string; type: string; vacated_duty: string | null }[])
      .find((b) => b.staff_id === "aarti-thakur");
    expect(block).toBeDefined();
    expect(block!.date).toBe("2026-12-17");
    expect(block!.type).toBe("Casual Leave");
    expect(block!.vacated_duty).toBeNull();

    // Cancel the approved leave
    const cancel = await api.inject({
      method: "POST",
      url: `/api/leave/${leaveId}/cancel`,
      headers: adminHeaders,
    });
    expect(cancel.statusCode).toBe(200);
    expect(cancel.json().leave.status).toBe("cancelled");

    // Verify cancelled leave is NOT in blocks
    const blocksAfterCancel = await api.inject({
      method: "GET",
      url: "/api/leave/blocks?month=2026-12",
      headers: adminHeaders,
    });
    const blockAfterCancel = (blocksAfterCancel.json().blocks as { staff_id: string; date: string }[])
      .find((b) => b.staff_id === "aarti-thakur" && b.date === "2026-12-17");
    expect(blockAfterCancel).toBeUndefined();

    // Verify audit trail in database
    const decisions = await db.leaveDecision.findMany({
      where: { leaveRequestId: leaveId },
      orderBy: { decidedAt: "asc" },
    });
    expect(decisions.length).toBeGreaterThanOrEqual(3); // submit + approve + cancel
  });

  it("rejects leave for inactive leave type", async () => {
    const api = app!;
    const response = await api.inject({
      method: "POST",
      url: "/api/leave",
      headers: adminHeaders,
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-18",
        type: "Non-existent Leave",
      },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("LEAVE_TYPE_NOT_ACTIVE");
  });

  it("blocks endpoint returns contract-shaped blocks", async () => {
    const api = app!;
    const response = await api.inject({
      method: "GET",
      url: "/api/leave/blocks?month=2026-12",
      headers: adminHeaders,
    });
    expect(response.statusCode).toBe(200);
    const blocks = response.json().blocks;
    blocks.forEach((b: { staff_id: string; date: string; type: string; vacated_duty: string | null }) => {
      expect(b).toHaveProperty("staff_id");
      expect(b).toHaveProperty("date");
      expect(b).toHaveProperty("type");
      expect(b).toHaveProperty("vacated_duty");
      // Contract v0: exactly 4 fields, no extras
      expect(Object.keys(b)).toEqual(["staff_id", "date", "type", "vacated_duty"]);
    });
  });

  it("rejects invalid month on blocks endpoint", async () => {
    const api = app!;
    const response = await api.inject({
      method: "GET",
      url: "/api/leave/blocks?month=2026-13",
      headers: adminHeaders,
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
  });
});
