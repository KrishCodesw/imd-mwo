import { describe, expect, it } from "vitest";
import { loadSeedAuthConfig } from "../src/auth/seed.js";

const baseEnv = {
  NODE_ENV: "test",
  SEED_ADMIN_EMAIL: "Admin@MWO.Local",
  SEED_ADMIN_PASSWORD: "admin-password",
  SEED_EMPLOYEE_EMAIL: "employee@mwo.local",
  SEED_EMPLOYEE_PASSWORD: "employee-password",
};

describe("seed auth configuration", () => {
  it("normalizes emails and optional empty values", () => {
    const config = loadSeedAuthConfig({
      ...baseEnv,
      SEED_ADMIN_NAME: "",
      SEED_EMPLOYEE_STAFF_ID: "",
    });

    expect(config.adminEmail).toBe("admin@mwo.local");
    expect(config.adminName).toBe("Admin");
    expect(config.employeeStaffId).toBeUndefined();
  });

  it("requires the administrator and employee credentials", () => {
    expect(() => loadSeedAuthConfig({ NODE_ENV: "test" })).toThrow();
  });

  it("refuses to seed production without an explicit override", () => {
    expect(() => loadSeedAuthConfig({ ...baseEnv, NODE_ENV: "production" })).toThrow(/production/);
    expect(() => loadSeedAuthConfig({
      ...baseEnv,
      NODE_ENV: "production",
      ALLOW_SEED: "true",
    })).not.toThrow();
  });
});
