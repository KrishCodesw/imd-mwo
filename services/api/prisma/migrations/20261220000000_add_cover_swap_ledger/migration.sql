-- Cover, swap and cancellation ledger (Issue #10).
-- Proposals never change the roster; approval does, inside one transaction.

ALTER TYPE "RosterEntrySource" ADD VALUE IF NOT EXISTS 'cancelled';

CREATE TYPE "DutyChangeKind" AS ENUM ('COVER', 'SWAP', 'CANCELLATION');
CREATE TYPE "DutyChangeStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED', 'CANCELLED');

CREATE TABLE "duty_changes" (
  "id" TEXT NOT NULL,
  "kind" "DutyChangeKind" NOT NULL,
  "status" "DutyChangeStatus" NOT NULL DEFAULT 'PROPOSED',
  "reason" TEXT NOT NULL,
  "requested_by" TEXT NOT NULL,
  "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decided_by" TEXT,
  "decided_at" TIMESTAMP(3),
  "decision_reason" TEXT,
  "leave_request_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "duty_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "duty_changes_status_idx" ON "duty_changes"("status");
CREATE INDEX "duty_changes_kind_idx" ON "duty_changes"("kind");
CREATE INDEX "duty_changes_requested_at_idx" ON "duty_changes"("requested_at");

ALTER TABLE "duty_changes" ADD CONSTRAINT "duty_changes_leave_request_id_fkey"
  FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "duty_change_legs" (
  "id" TEXT NOT NULL,
  "duty_change_id" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "vacated_staff_id" TEXT NOT NULL,
  "vacated_date" DATE NOT NULL,
  "vacated_location" TEXT NOT NULL,
  "vacated_duty" TEXT NOT NULL,
  "vacated_entry_id" TEXT,
  "original_source" "RosterEntrySource" NOT NULL DEFAULT 'roster',
  "covering_staff_id" TEXT,
  "covering_duty" TEXT,
  "cover_entry_id" TEXT,

  CONSTRAINT "duty_change_legs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "duty_change_legs_duty_change_id_idx" ON "duty_change_legs"("duty_change_id");
CREATE INDEX "duty_change_legs_vacated_entry_id_idx" ON "duty_change_legs"("vacated_entry_id");
CREATE INDEX "duty_change_legs_vacated_staff_id_vacated_date_idx" ON "duty_change_legs"("vacated_staff_id", "vacated_date");
CREATE INDEX "duty_change_legs_covering_staff_id_vacated_date_idx" ON "duty_change_legs"("covering_staff_id", "vacated_date");

ALTER TABLE "duty_change_legs" ADD CONSTRAINT "duty_change_legs_duty_change_id_fkey"
  FOREIGN KEY ("duty_change_id") REFERENCES "duty_changes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "duty_change_legs" ADD CONSTRAINT "duty_change_legs_vacated_staff_id_fkey"
  FOREIGN KEY ("vacated_staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "duty_change_legs" ADD CONSTRAINT "duty_change_legs_covering_staff_id_fkey"
  FOREIGN KEY ("covering_staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "duty_change_decisions" (
  "id" TEXT NOT NULL,
  "duty_change_id" TEXT NOT NULL,
  "from_status" "DutyChangeStatus",
  "to_status" "DutyChangeStatus" NOT NULL,
  "decided_by" TEXT NOT NULL,
  "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reason" TEXT,

  CONSTRAINT "duty_change_decisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "duty_change_decisions_duty_change_id_idx" ON "duty_change_decisions"("duty_change_id");

ALTER TABLE "duty_change_decisions" ADD CONSTRAINT "duty_change_decisions_duty_change_id_fkey"
  FOREIGN KEY ("duty_change_id") REFERENCES "duty_changes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DUTY_CHANGE_PROPOSED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DUTY_CHANGE_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DUTY_CHANGE_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DUTY_CHANGE_CANCELLED';
