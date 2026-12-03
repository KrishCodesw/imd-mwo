CREATE TYPE "RosterEntrySource" AS ENUM ('roster', 'override', 'cover', 'leave');

CREATE TABLE "staff" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "roster_entries" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "location" TEXT NOT NULL,
    "duty" TEXT NOT NULL,
    "source" "RosterEntrySource" NOT NULL DEFAULT 'roster',
    CONSTRAINT "roster_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "roster_entries_date_location_idx" ON "roster_entries"("date", "location");
CREATE INDEX "roster_entries_staff_id_date_idx" ON "roster_entries"("staff_id", "date");

ALTER TABLE "roster_entries"
ADD CONSTRAINT "roster_entries_staff_id_fkey"
FOREIGN KEY ("staff_id") REFERENCES "staff"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
