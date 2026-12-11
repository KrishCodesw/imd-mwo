import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { hashPassword } from "./password.js";
import {
  PERMISSION_DESCRIPTIONS,
  PERMISSIONS,
  ROLES,
  ROLE_PERMISSIONS,
  type PermissionKey,
} from "./rbac.js";

export type SeedAuthConfig = {
  adminEmail: string;
  adminPassword: string;
  adminName?: string;
  employeeEmail: string;
  employeePassword: string;
  employeeName?: string;
  employeeStaffId?: string;
};

const seedEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  ALLOW_SEED: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().trim().email(),
  SEED_ADMIN_PASSWORD: z.string().min(1),
  SEED_ADMIN_NAME: z.string().trim().min(1).optional(),
  SEED_EMPLOYEE_EMAIL: z.string().trim().email(),
  SEED_EMPLOYEE_PASSWORD: z.string().min(1),
  SEED_EMPLOYEE_NAME: z.string().trim().min(1).optional(),
  SEED_EMPLOYEE_STAFF_ID: z.string().trim().min(1).optional(),
});

export function loadSeedAuthConfig(env: NodeJS.ProcessEnv = process.env): SeedAuthConfig {
  const normalizedEnv = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [key, value === "" ? undefined : value]),
  ) as NodeJS.ProcessEnv;
  const parsed = seedEnvSchema.parse(normalizedEnv);
  if (parsed.NODE_ENV === "production" && parsed.ALLOW_SEED !== "true") {
    throw new Error("Refusing to seed auth users in production. Set ALLOW_SEED=true only for a controlled setup.");
  }

  return {
    adminEmail: parsed.SEED_ADMIN_EMAIL.toLowerCase(),
    adminPassword: parsed.SEED_ADMIN_PASSWORD,
    adminName: parsed.SEED_ADMIN_NAME ?? "Admin",
    employeeEmail: parsed.SEED_EMPLOYEE_EMAIL.toLowerCase(),
    employeePassword: parsed.SEED_EMPLOYEE_PASSWORD,
    employeeName: parsed.SEED_EMPLOYEE_NAME ?? "Employee",
    employeeStaffId: parsed.SEED_EMPLOYEE_STAFF_ID,
  };
}

export async function seedAuth(
  prisma: PrismaClient,
  config: SeedAuthConfig,
): Promise<void> {
  const roleDescriptions: Record<string, string> = {
    [ROLES.ADMIN]: "Full administrative access.",
    [ROLES.EMPLOYEE]: "Employee self-service access.",
  };

  for (const roleKey of Object.keys(ROLE_PERMISSIONS) as Array<keyof typeof ROLE_PERMISSIONS>) {
    await prisma.role.upsert({
      where: { key: roleKey },
      update: { name: roleKey, description: roleDescriptions[roleKey] },
      create: { key: roleKey, name: roleKey, description: roleDescriptions[roleKey] },
    });
  }

  for (const permissionKey of Object.values(PERMISSIONS) as PermissionKey[]) {
    await prisma.permission.upsert({
      where: { key: permissionKey },
      update: { description: PERMISSION_DESCRIPTIONS[permissionKey] },
      create: { key: permissionKey, description: PERMISSION_DESCRIPTIONS[permissionKey] },
    });
  }

  for (const [roleKey, permissions] of Object.entries(ROLE_PERMISSIONS) as Array<[
    keyof typeof ROLE_PERMISSIONS,
    PermissionKey[],
  ]>) {
    await prisma.rolePermission.deleteMany({
      where: {
        roleKey,
        permissionKey: { notIn: permissions },
      },
    });
    for (const permissionKey of permissions) {
      await prisma.rolePermission.upsert({
        where: {
          roleKey_permissionKey: {
            roleKey,
            permissionKey,
          },
        },
        update: {},
        create: { roleKey, permissionKey },
      });
    }
  }

  if (config.employeeStaffId) {
    const staff = await prisma.staff.findUnique({ where: { id: config.employeeStaffId } });
    if (!staff) {
      throw new Error("SEED_EMPLOYEE_STAFF_ID does not match a seeded staff member.");
    }
  }

  const [adminHash, employeeHash] = await Promise.all([
    hashPassword(config.adminPassword),
    hashPassword(config.employeePassword),
  ]);

  await prisma.user.upsert({
    where: { email: config.adminEmail },
    update: {
      passwordHash: adminHash,
      name: config.adminName,
      roleKey: ROLES.ADMIN,
      isActive: true,
    },
    create: {
      email: config.adminEmail,
      passwordHash: adminHash,
      name: config.adminName,
      roleKey: ROLES.ADMIN,
      isActive: true,
    },
  });

  await prisma.user.upsert({
    where: { email: config.employeeEmail },
    update: {
      passwordHash: employeeHash,
      name: config.employeeName,
      roleKey: ROLES.EMPLOYEE,
      isActive: true,
      ...(config.employeeStaffId ? { staffId: config.employeeStaffId } : {}),
    },
    create: {
      email: config.employeeEmail,
      passwordHash: employeeHash,
      name: config.employeeName,
      roleKey: ROLES.EMPLOYEE,
      staffId: config.employeeStaffId ?? null,
      isActive: true,
    },
  });

  console.log(`Seeded auth users: ${config.adminEmail} (ADMIN), ${config.employeeEmail} (EMPLOYEE).`);
}
