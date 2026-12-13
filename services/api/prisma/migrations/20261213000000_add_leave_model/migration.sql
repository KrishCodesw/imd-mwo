CREATE TYPE "LeaveStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "leave_types" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "is_sample" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex (must exist before INSERT ... ON CONFLICT)
CREATE UNIQUE INDEX "leave_types_code_key" ON "leave_types"("code");

-- Seed confirmed sample leave types (unconfirmed MWO policy, marked is_sample)
INSERT INTO "leave_types" ("id", "code", "label", "is_sample", "active") VALUES
    ('lt-casual-leave', 'Casual Leave', 'Casual Leave', true, true),
    ('lt-earned-leave', 'Earned Leave', 'Earned Leave', true, true),
    ('lt-paternity-leave', 'Paternity Leave', 'Paternity Leave', true, true),
    ('lt-restricted-holiday', 'Restricted Holiday', 'Restricted Holiday', true, true),
    ('lt-compensatory-leave', 'Compensatory Leave', 'Compensatory Leave', true, true)
ON CONFLICT ("code") DO UPDATE SET
    "label" = EXCLUDED."label",
    "is_sample" = EXCLUDED."is_sample",
    "active" = EXCLUDED."active";

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'DRAFT',
    "vacated_duty" TEXT,
    "vacated_entry_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "decided_by" TEXT,
    "decision_reason" TEXT,
    "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "applied_by" TEXT NOT NULL,
    "remarks" TEXT,
    "source" TEXT,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_decisions" (
    "id" TEXT NOT NULL,
    "leave_request_id" TEXT NOT NULL,
    "from_status" "LeaveStatus" NOT NULL,
    "to_status" "LeaveStatus" NOT NULL,
    "decided_by" TEXT NOT NULL,
    "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT,

    CONSTRAINT "leave_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_balances" (
    "staff_id" TEXT NOT NULL,
    "leave_type" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("staff_id","leave_type","year")
);

-- CreateIndex
CREATE INDEX "leave_requests_staff_id_date_idx" ON "leave_requests"("staff_id", "date");

-- CreateIndex
CREATE INDEX "leave_requests_date_idx" ON "leave_requests"("date");

-- CreateIndex
CREATE INDEX "leave_requests_status_idx" ON "leave_requests"("status");

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_type_fkey" FOREIGN KEY ("type") REFERENCES "leave_types"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_decisions" ADD CONSTRAINT "leave_decisions_leave_request_id_fkey" FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_leave_type_fkey" FOREIGN KEY ("leave_type") REFERENCES "leave_types"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
