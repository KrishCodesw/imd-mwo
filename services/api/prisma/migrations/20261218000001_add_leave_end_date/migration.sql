-- Multi-day leave: add optional end_date to leave_requests.
-- A leave with end_date NULL is single-day; end_date >= date when set.

ALTER TABLE "leave_requests" ADD COLUMN "end_date" DATE;

CREATE INDEX "leave_requests_end_date_idx" ON "leave_requests"("end_date");
