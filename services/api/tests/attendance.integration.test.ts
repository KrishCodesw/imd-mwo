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
let adminHeaders: { authorization: string };
let employeeHeaders: { authorization: string };

integration("attendance API PostgreSQL integration", () => {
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

  it("seeds the configurable sample statuses", async () => {
    const response = await app!.inject({
      method: "GET",
      url: "/api/attendance/statuses",
      headers: employeeHeaders,
    });
    expect(response.statusCode).toBe(200);
    const codes = response.json().statuses.map((status: { code: string }) => status.code);
    expect(codes).toEqual(expect.arrayContaining(["present", "absent", "leave"]));
  });

  it("lets an admin record, correct and clear attendance with audit rows", async () => {
    const api = app!;
    const db = prisma!;

    const created = await api.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: adminHeaders,
      payload: {
        staff_id: "aarti-thakur",
        date: "2026-12-20",
        status: "present",
        remark: "Integration fixture",
      },
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().record.status_label).toBe("Present");

    const updated = await api.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: adminHeaders,
      payload: { staff_id: "aarti-thakur", date: "2026-12-20", status: "absent" },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().record.status).toBe("absent");

    const list = await api.inject({
      method: "GET",
      url: "/api/attendance?month=2026-12",
      headers: employeeHeaders,
    });
    expect(list.statusCode).toBe(200);
    expect(
      list.json().records.find(
        (record: { staff_id: string; date: string }) =>
          record.staff_id === "aarti-thakur" && record.date === "2026-12-20",
      ).status,
    ).toBe("absent");

    const cleared = await api.inject({
      method: "DELETE",
      url: "/api/attendance/aarti-thakur/2026-12-20",
      headers: adminHeaders,
    });
    expect(cleared.statusCode).toBe(204);

    const audit = await db.auditEvent.findMany({
      where: { targetType: "attendance_record", scopeMonth: "2026-12" },
      orderBy: { occurredAt: "asc" },
    });
    const actions = audit.map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining(["ATTENDANCE_RECORDED", "ATTENDANCE_UPDATED", "ATTENDANCE_CLEARED"]),
    );
  });

  it("blocks employee writes but allows reads", async () => {
    const api = app!;
    const write = await api.inject({
      method: "PUT",
      url: "/api/attendance",
      headers: employeeHeaders,
      payload: { staff_id: "aarti-thakur", date: "2026-12-21", status: "present" },
    });
    expect(write.statusCode).toBe(403);

    const read = await api.inject({
      method: "GET",
      url: "/api/attendance?month=2026-12",
      headers: employeeHeaders,
    });
    expect(read.statusCode).toBe(200);
  });
});
