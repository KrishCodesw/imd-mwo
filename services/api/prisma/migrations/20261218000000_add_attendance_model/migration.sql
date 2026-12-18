-- Attendance: configurable status catalog, daily records and audit actions.
-- Status codes are data, seeded with the draft example set (present, absent,
-- leave). NOT_RECORDED is virtual: it is the absence of a row, never stored.

CREATE TABLE "attendance_statuses" (
  "code" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_sample" BOOLEAN NOT NULL DEFAULT false,

  CONSTRAINT "attendance_statuses_pkey" PRIMARY KEY ("code")
);

INSERT INTO "attendance_statuses" ("code", "label", "active", "sort_order", "is_sample") VALUES
  ('present', 'Present', true, 1, true),
  ('absent', 'Absent', true, 2, true),
  ('leave', 'Leave', true, 3, true)
ON CONFLICT ("code") DO UPDATE SET
  "label" = EXCLUDED."label",
  "active" = EXCLUDED."active",
  "sort_order" = EXCLUDED."sort_order",
  "is_sample" = EXCLUDED."is_sample";

CREATE TABLE "attendance_records" (
  "id" TEXT NOT NULL,
  "staff_id" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "status" TEXT NOT NULL,
  "remark" TEXT,
  "recorded_by" TEXT NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_by" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attendance_records_staff_id_date_key" ON "attendance_records"("staff_id", "date");
CREATE INDEX "attendance_records_date_idx" ON "attendance_records"("date");
CREATE INDEX "attendance_records_status_idx" ON "attendance_records"("status");

ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_status_fkey"
  FOREIGN KEY ("status") REFERENCES "attendance_statuses"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ATTENDANCE_RECORDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ATTENDANCE_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ATTENDANCE_CLEARED';
