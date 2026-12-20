import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { PrismaClient, type Prisma, type RosterEntrySource } from "@prisma/client";
import { loadSeedAuthConfig, seedAuth } from "./auth/seed.js";

type SeedStaff = {
  name: string;
  designation: string;
  group: string;
};

type SeedDutyArrangement = {
  location: "MWO" | "Juhu";
  date: string;
  name: string;
  duty: string;
  kind: "roster" | "leave" | "cover" | "cancelled";
};

function readSeed<T>(path: URL): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function staffId(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function seedEntryId(row: SeedDutyArrangement, id: string) {
  const key = [id, row.date, row.location, row.kind, row.duty].join("|");
  return "seed-" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

const SAMPLE_LEAVE_TYPES = [
  { code: "Casual Leave", label: "Casual Leave" },
  { code: "Earned Leave", label: "Earned Leave" },
  { code: "Paternity Leave", label: "Paternity Leave" },
  { code: "Restricted Holiday", label: "Restricted Holiday" },
  { code: "Compensatory Leave", label: "Compensatory Leave" },
] as const;

const SAMPLE_ATTENDANCE_STATUSES = [
  { code: "present", label: "Present", sortOrder: 1 },
  { code: "absent", label: "Absent", sortOrder: 2 },
  { code: "leave", label: "Leave", sortOrder: 3 },
] as const;

export async function seedAttendanceStatuses(
  prisma: PrismaClient,
): Promise<void> {
  for (const status of SAMPLE_ATTENDANCE_STATUSES) {
    await prisma.attendanceStatus.upsert({
      where: { code: status.code },
      update: {
        label: status.label,
        sortOrder: status.sortOrder,
        isSample: true,
        active: true,
      },
      create: {
        code: status.code,
        label: status.label,
        sortOrder: status.sortOrder,
        isSample: true,
        active: true,
      },
    });
  }
}

export async function seedLeaveTypes(
  prisma: PrismaClient,
): Promise<void> {
  for (const lt of SAMPLE_LEAVE_TYPES) {
    await prisma.leaveType.upsert({
      where: { code: lt.code },
      update: { label: lt.label, isSample: true, active: true },
      create: { code: lt.code, label: lt.label, isSample: true, active: true },
    });
  }
}

export async function seedDatabase(
  prisma: Prisma.TransactionClient | PrismaClient,
  staff: SeedStaff[],
  arrangements: SeedDutyArrangement[],
) {
  const ids = new Set<string>();
  for (const person of staff) {
    const id = staffId(person.name);
    if (ids.has(id)) throw new Error("Duplicate deterministic staff id: " + id);
    ids.add(id);
    await prisma.staff.upsert({
      where: { id },
      update: { name: person.name, designation: person.designation, groupName: person.group },
      create: { id, name: person.name, designation: person.designation, groupName: person.group },
    });
  }

  const sourceByKind: Record<Exclude<SeedDutyArrangement["kind"], "cancelled">, RosterEntrySource> = {
    roster: "roster",
    leave: "leave",
    cover: "cover",
  };

  for (const row of arrangements) {
    if (row.kind === "cancelled") continue;
    const id = staffId(row.name);
    const date = new Date(row.date + "T00:00:00.000Z");
    const entryId = seedEntryId(row, id);
    const data = {
      staffId: id,
      date,
      location: row.location,
      duty: row.duty,
      source: sourceByKind[row.kind],
    };
    await prisma.rosterEntry.upsert({
      where: { id: entryId },
      update: data,
      create: { id: entryId, ...data },
    });
  }
}

export async function seedFromFiles(prisma: PrismaClient) {
  const staff = readSeed<SeedStaff[]>(new URL("../../../seed/staff.json", import.meta.url));
  const arrangements = readSeed<SeedDutyArrangement[]>(
    new URL("../../../seed/sample_duty_arrangements.json", import.meta.url),
  );
  await seedDatabase(prisma, staff, arrangements);
  await seedLeaveTypes(prisma);
  await seedAttendanceStatuses(prisma);
  await seedAuth(prisma, loadSeedAuthConfig());
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await seedFromFiles(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
