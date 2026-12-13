-- Audit history and generated duty arrangement sheets (Issue #9).
-- Append-only: the trigger below rejects any update or delete of an audit row.

CREATE TYPE "AuditAction" AS ENUM (
  'ROSTER_ENTRY_CREATED',
  'ROSTER_ENTRY_UPDATED',
  'ROSTER_ENTRY_DELETED',
  'ROSTER_SUBMITTED',
  'SHEET_GENERATED'
);

CREATE TABLE "audit_events" (
  "id" TEXT NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actor_id" TEXT NOT NULL,
  "actor_email" TEXT,
  "actor_role" TEXT NOT NULL,
  "action" "AuditAction" NOT NULL,
  "target_type" TEXT NOT NULL,
  "target_id" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "reason" TEXT,
  "source" TEXT NOT NULL DEFAULT 'api',
  "scope_month" TEXT,

  CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "audit_events_occurred_at_idx" ON "audit_events" ("occurred_at");
CREATE INDEX "audit_events_target_type_target_id_idx" ON "audit_events" ("target_type", "target_id");
CREATE INDEX "audit_events_scope_month_idx" ON "audit_events" ("scope_month");

CREATE OR REPLACE FUNCTION "prevent_audit_event_change"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_events_append_only"
BEFORE UPDATE OR DELETE ON "audit_events"
FOR EACH ROW EXECUTE FUNCTION "prevent_audit_event_change"();

CREATE TABLE "generated_sheets" (
  "id" TEXT NOT NULL,
  "month" TEXT NOT NULL,
  "sheet_date" DATE NOT NULL,
  "location" TEXT,
  "generated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generated_by" TEXT NOT NULL,
  "rows" JSONB NOT NULL,
  "warnings" JSONB NOT NULL,

  CONSTRAINT "generated_sheets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "generated_sheets_month_sheet_date_idx" ON "generated_sheets" ("month", "sheet_date");
