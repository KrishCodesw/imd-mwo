import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient, type RosterEntrySource } from "@prisma/client";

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

const prisma = new PrismaClient();

function readSeed<T>(path: URL): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function staffId(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function seedEntryId(row: SeedDutyArrangement, id: string) {
  const key = [id, row.date, row.location, row.kind].join("|");
  return "seed-" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

async function main() {
  const staff = readSeed<SeedStaff[]>(new URL("../../../seed/staff.json", import.meta.url));
  const arrangements = readSeed<SeedDutyArrangement[]>(
    new URL("../../../seed/sample_duty_arrangements.json", import.meta.url),
  );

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

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
