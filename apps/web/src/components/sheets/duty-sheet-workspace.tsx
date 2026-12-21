"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { canAccessDutySheets } from "@/lib/auth/access";
import { RosterApiError } from "@/lib/api/client";
import { downloadRosterExport } from "@/lib/roster/export";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
import {
  currentMonthKey,
  monthLabelFromKey,
  monthPartsFromKey,
} from "@/lib/leave/calendar";
import {
  fetchAuditEvents,
  generateSheet,
  openPrintableSheet,
  submitRosterMonth,
} from "@/lib/sheets/api";
import type {
  AuditEvent,
  SheetDocument,
  SheetKind,
  SheetLocation,
  SheetRow,
} from "@/lib/sheets/types";

type PendingAction = "generate" | "submit" | "export" | "print" | null;

const KIND_LABELS: Record<SheetKind, string> = {
  roster: "Roster",
  leave: "Leave",
  cover: "Cover",
  cancelled: "Cancelled",
};

const ACTION_LABELS: Record<string, string> = {
  roster_entry_created: "Roster entry added",
  roster_entry_updated: "Roster entry changed",
  roster_entry_deleted: "Roster entry removed",
  roster_submitted: "Roster month submitted",
  sheet_generated: "Sheet generated",
  leave_submitted: "Leave submitted",
  leave_approved: "Leave approved",
  leave_rejected: "Leave rejected",
  leave_cancelled: "Leave cancelled",
  duty_change_proposed: "Duty change proposed",
  duty_change_approved: "Duty change approved",
  duty_change_rejected: "Duty change rejected",
  duty_change_cancelled: "Duty change cancelled",
};

const LOCATION_ORDER: SheetLocation[] = ["MWO", "Juhu"];

function toApiError(err: unknown): RosterApiError {
  if (err instanceof RosterApiError) return err;
  return new RosterApiError(String(err ?? "Unknown error"), {
    code: "NETWORK_ERROR",
    status: 0,
  });
}

function locationRank(location: SheetLocation): number {
  const index = LOCATION_ORDER.indexOf(location);
  return index === -1 ? LOCATION_ORDER.length : index;
}

function monthParts(monthKey: string): { year: number; monthIndex: number } {
  return monthPartsFromKey(monthKey) ?? {
    year: new Date().getUTCFullYear(),
    monthIndex: new Date().getUTCMonth(),
  };
}

/** Rows keep the sheet's own order: date, then location, then staff name. */
export function sortSheetRows(rows: SheetRow[]): SheetRow[] {
  return [...rows].sort((left, right) =>
    left.date.localeCompare(right.date)
    || locationRank(left.location) - locationRank(right.location)
    || left.name.localeCompare(right.name, "en"));
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actorLabel(event: AuditEvent): string {
  if (event.actor.email) return event.actor.email;
  return event.actor.id;
}

export function DutySheetWorkspace() {
  const { user, canWriteRoster } = useAuth();
  const allowed = canAccessDutySheets(user);

  const [month, setMonth] = useState(() => currentMonthKey());
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<SheetDocument | null>(null);
  const [sheetMonth, setSheetMonth] = useState<string | null>(null);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [auditStatus, setAuditStatus] = useState<"loading" | "idle" | "error">("loading");
  const [pending, setPending] = useState<PendingAction>(null);
  const [error, setError] = useState<RosterApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parts = monthParts(month);
  const monthLabel = monthLabelFromKey(month);

  const runAuditFetch = useCallback(
    (targetMonth: string, signal?: AbortSignal): Promise<void> =>
      fetchAuditEvents({ month: targetMonth, limit: 100 }, signal)
        .then((events) => {
          if (signal?.aborted) return;
          setAuditEvents(events);
          setAuditStatus("idle");
        })
        .catch((err) => {
          if (signal?.aborted) return;
          setAuditEvents([]);
          setAuditStatus("error");
          setError(toApiError(err));
        }),
    [],
  );

  // Reloading the history is a user action, so the loading flag is only set
  // from a handler; the mount effect just fetches.
  const refreshAudit = useCallback(async (targetMonth: string) => {
    setAuditStatus("loading");
    await runAuditFetch(targetMonth);
  }, [runAuditFetch]);

  useEffect(() => {
    const controller = new AbortController();
    void runAuditFetch(month, controller.signal);
    return () => controller.abort();
  }, [month, runAuditFetch]);

  const handleMonthChange = useCallback((year: number, monthIndex: number) => {
    const next = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    setMonth(next);
    setSheet(null);
    setSheetMonth(null);
    setAuditStatus("loading");
    setPending(null);
    setError(null);
    setNotice(null);
  }, []);

  const handleGenerate = useCallback(async () => {
    setPending("generate");
    setError(null);
    setNotice(null);
    try {
      const generated = await generateSheet(month);
      setSheet(generated);
      setSheetMonth(month);
      setNotice(
        `Generated a sheet for ${monthLabel} with ${generated.rows.length} `
        + `${generated.rows.length === 1 ? "row" : "rows"}.`,
      );
      await refreshAudit(month);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(null);
    }
  }, [month, monthLabel, refreshAudit]);

  const handleSubmitMonth = useCallback(async () => {
    setPending("submit");
    setError(null);
    setNotice(null);
    try {
      const submission = await submitRosterMonth(month, note.trim() || undefined);
      setNotice(
        `Roster for ${monthLabel} submitted by ${submission.submitted_by} `
        + `(${submission.entry_count} entries).`,
      );
      setNote("");
      await refreshAudit(month);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(null);
    }
  }, [month, monthLabel, note, refreshAudit]);

  const handleExport = useCallback(async () => {
    setPending("export");
    setError(null);
    setNotice(null);
    try {
      const filename = await downloadRosterExport(month);
      setNotice(`Exported the roster for ${monthLabel} as ${filename}.`);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(null);
    }
  }, [month, monthLabel]);

  const handlePrint = useCallback(async () => {
    if (!sheet) return;
    setPending("print");
    setError(null);
    setNotice(null);
    try {
      await openPrintableSheet(sheet.sheet_id);
      setNotice("Opened the printable sheet. Use the browser's Print command to save it as a PDF.");
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(null);
    }
  }, [sheet]);

  const rows = useMemo(() => (sheet ? sortSheetRows(sheet.rows) : []), [sheet]);

  if (!allowed) {
    return (
      <>
        <header className="page-heading">
          <p className="eyebrow">DUTY SHEETS</p>
          <h1>Duty sheet</h1>
        </header>
        <section className="workspace-section" aria-labelledby="sheet-denied-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Restricted</p>
              <h2 id="sheet-denied-heading">Administrators only</h2>
            </div>
          </div>
          <div className="section-body">
            <p className="read-only-help">
              Generating and submitting a duty sheet is an administrative action.
              Ask an administrator if you need a sheet for this month.
            </p>
          </div>
        </section>
      </>
    );
  }

  const busy = pending !== null;
  const shownMonth = sheetMonth ?? month;

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">DUTY SHEETS</p>
        <h1>Duty sheet</h1>
        <p className="page-heading-copy">
          Submit a roster month, generate its duty arrangement sheet, then print
          it or export the roster to Excel. Generating a sheet never changes the
          live roster.
        </p>
      </header>

      <section className="workspace-section" aria-labelledby="sheet-controls-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Month</p>
            <h2 id="sheet-controls-heading">{monthLabel}</h2>
          </div>
          <div className="section-context" aria-label="Selected month">
            <span>{month}</span>
          </div>
        </div>

        <div className="section-body">
          <div className="sheet-controls">
            <MonthYearPicker
              year={parts.year}
              monthIndex={parts.monthIndex}
              onChange={handleMonthChange}
            />

            <div className="sheet-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={handleSubmitMonth}
                disabled={busy || !canWriteRoster}
              >
                {pending === "submit" ? "Submitting…" : "Submit month"}
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={handleGenerate}
                disabled={busy}
              >
                {pending === "generate" ? "Generating…" : "Generate sheet"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={handleExport}
                disabled={busy}
              >
                {pending === "export" ? "Exporting…" : "Export to Excel"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={handlePrint}
                disabled={busy || !sheet}
              >
                {pending === "print" ? "Opening…" : "Print / Save as PDF"}
              </button>
            </div>

            <div className="control-field sheet-note-field">
              <label htmlFor="sheet-submission-note">
                Submission note (optional)
              </label>
              <input
                id="sheet-submission-note"
                type="text"
                maxLength={500}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Recorded with the approval event"
                disabled={busy}
              />
            </div>
          </div>

          {error && (
            <p className="sheet-error" role="alert">
              {error.message}
              {error.code ? ` (${error.code})` : ""}
            </p>
          )}

          {notice && (
            <p className="sheet-notice" role="status">
              {notice}
            </p>
          )}
        </div>
      </section>

      <section className="workspace-section" aria-labelledby="sheet-preview-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Sheet</p>
            <h2 id="sheet-preview-heading">{shownMonth}</h2>
            <p className="section-copy">
              One row per staff member and duty date. Duty codes and leave types
              are shown exactly as recorded.
            </p>
          </div>
          {sheet && (
            <div className="section-context" aria-label="Generated sheet">
              <span>Issued {sheet.sheet_date}</span>
              <span>{sheet.rows.length} rows</span>
            </div>
          )}
        </div>

        <div className="section-body">
          {!sheet ? (
            <p className="loading-message">
              No sheet generated for {monthLabel} yet. Generate one to preview it.
            </p>
          ) : (
            <>
              {sheet.warnings.length > 0 && (
                <div className="sheet-warnings" role="note">
                  <h3>Generation warnings</h3>
                  <ul>
                    {sheet.warnings.map((warning) => (
                      <li key={warning.code}>
                        <strong>{warning.code}</strong> — {warning.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {rows.length === 0 ? (
                <p className="loading-message">
                  The generated sheet has no rows. The roster for {shownMonth} may
                  be empty, or every entry may be missing a confirmed rule.
                </p>
              ) : (
                <div className="sheet-table-wrap">
                  <table className="sheet-table">
                    <caption className="visually-hidden">
                      Generated duty arrangement sheet for {shownMonth}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Date</th>
                        <th scope="col">Location</th>
                        <th scope="col">Staff</th>
                        <th scope="col">Designation</th>
                        <th scope="col">Duty</th>
                        <th scope="col">Leave</th>
                        <th scope="col">Kind</th>
                        <th scope="col">Remark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        <tr key={`${row.date}-${row.location}-${row.name}-${index}`}>
                          <td>{row.date}</td>
                          <td>{row.location}</td>
                          <td>{row.name}</td>
                          <td>{row.designation}</td>
                          <td>
                            <span className="duty-code">{row.duty}</span>
                          </td>
                          <td>{row.leave_type ?? ""}</td>
                          <td>
                            <span className={`sheet-kind sheet-kind--${row.kind}`}>
                              {KIND_LABELS[row.kind]}
                            </span>
                          </td>
                          <td>{row.remark}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="sheet-footnote">
                Rules baseline: {sheet.source.rules_version} · generated{" "}
                {formatTimestamp(sheet.generated_at)} by {sheet.generated_by}
              </p>
            </>
          )}
        </div>
      </section>

      <section className="workspace-section" aria-labelledby="sheet-audit-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">History</p>
            <h2 id="sheet-audit-heading">Audit history</h2>
            <p className="section-copy">
              Append-only record for {monthLabel}: roster changes, the submission,
              generated sheets and leave decisions.
            </p>
          </div>
          <div className="section-context" aria-label="Audit event count">
            <span>{auditEvents.length} events</span>
          </div>
        </div>

        <div className="section-body">
          {auditStatus === "loading" && (
            <p className="loading-message">Loading audit history…</p>
          )}

          {auditStatus === "error" && (
            <p className="loading-message">
              The audit history could not be loaded.
            </p>
          )}

          {auditStatus === "idle" && auditEvents.length === 0 && (
            <p className="loading-message">
              No audit events recorded for {monthLabel} yet.
            </p>
          )}

          {auditStatus === "idle" && auditEvents.length > 0 && (
            <ol className="audit-list">
              {auditEvents.map((event) => (
                <li key={event.id} className="audit-item">
                  <div className="audit-item-main">
                    <span className="audit-action">
                      {ACTION_LABELS[event.action] ?? event.action}
                    </span>
                    <span className="audit-target">
                      {event.target_type.replace(/_/g, " ")} · {event.target_id}
                    </span>
                  </div>
                  <div className="audit-item-meta">
                    <span>{formatTimestamp(event.occurred_at)}</span>
                    <span>{actorLabel(event)}</span>
                    <span className={`audit-source audit-source--${event.source}`}>
                      {event.source === "leave_decision" ? "leave record" : "api"}
                    </span>
                  </div>
                  {event.reason && (
                    <p className="audit-reason">{event.reason}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </>
  );
}
