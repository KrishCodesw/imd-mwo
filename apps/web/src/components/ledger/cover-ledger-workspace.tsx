"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { canAccessCoverLedger } from "@/lib/auth/access";
import { fetchMonthlyRoster, RosterApiError } from "@/lib/api/client";
import type { RosterEntry } from "@/lib/api/types";
import { fetchStaff } from "@/lib/leave/api";
import {
  currentMonthKey,
  monthLabelFromKey,
  monthPartsFromKey,
} from "@/lib/leave/calendar";
import { MonthYearPicker } from "@/components/roster/month-year-picker";
import {
  approveDutyChange,
  cancelDutyChange,
  fetchDutyChanges,
  proposeDutyChange,
  rejectDutyChange,
} from "@/lib/ledger/api";
import type {
  DetectedSwap,
  DutyChange,
  DutyChangeKind,
  DutyChangeStatus,
  LedgerStaff,
  ProposeDutyChangeLeg,
} from "@/lib/ledger/types";

type PendingAction = "propose" | `approve:${string}` | `reject:${string}` | `cancel:${string}` | null;
type StatusFilter = "all" | DutyChangeStatus;
type LedgerRosterEntry = RosterEntry & { date: string; location: string };

const KIND_LABELS: Record<DutyChangeKind, string> = {
  cover: "Cover",
  swap: "Swap",
  cancellation: "Cancellation",
};

const STATUS_LABELS: Record<DutyChangeStatus, string> = {
  proposed: "Proposed",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function toApiError(err: unknown): RosterApiError {
  if (err instanceof RosterApiError) return err;
  return new RosterApiError(String(err ?? "Unknown error"), {
    code: "NETWORK_ERROR",
    status: 0,
  });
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

function entryLabel(entry: LedgerRosterEntry): string {
  return `${entry.date} · ${entry.location} · ${entry.name} · ${entry.duty} (${entry.source})`;
}

function monthParts(monthKey: string): { year: number; monthIndex: number } {
  return monthPartsFromKey(monthKey) ?? {
    year: new Date().getUTCFullYear(),
    monthIndex: new Date().getUTCMonth(),
  };
}

function formatShortDate(date: string): string {
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}-${month}-${year}` : date;
}

export function CoverLedgerWorkspace() {
  const { user, canWriteCover, canApproveCover } = useAuth();
  const allowed = canAccessCoverLedger(user);

  const [month, setMonth] = useState(() => currentMonthKey());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [changes, setChanges] = useState<DutyChange[]>([]);
  const [detectedSwaps, setDetectedSwaps] = useState<DetectedSwap[]>([]);
  const [rosterEntries, setRosterEntries] = useState<LedgerRosterEntry[]>([]);
  const [staff, setStaff] = useState<LedgerStaff[]>([]);
  const [status, setStatus] = useState<"loading" | "idle" | "error">("loading");
  const [pending, setPending] = useState<PendingAction>(null);
  const [error, setError] = useState<RosterApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  const [kind, setKind] = useState<DutyChangeKind>("cover");
  const [reason, setReason] = useState("");
  const [vacatedEntryId, setVacatedEntryId] = useState("");
  const [coveringStaffId, setCoveringStaffId] = useState("");
  const [swapEntryA, setSwapEntryA] = useState("");
  const [swapEntryB, setSwapEntryB] = useState("");
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({});

  const parts = monthParts(month);
  const monthLabel = monthLabelFromKey(month);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    void fetchStaff({ active: true })
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setStaff(loaded);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setStaff([]);
      });
    return () => controller.abort();
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();

    const load = async () => {
      setStatus("loading");
      setError(null);
      try {
        const result = await fetchDutyChanges(
          {
            month,
            status: statusFilter === "all" ? undefined : statusFilter,
            detectSwaps: true,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setChanges(result.changes);
        setDetectedSwaps(result.detected_swaps ?? []);
        setStatus("idle");
      } catch (err) {
        if (controller.signal.aborted) return;
        setChanges([]);
        setDetectedSwaps([]);
        setStatus("error");
        setError(toApiError(err));
      }
    };

    void load();
    return () => controller.abort();
  }, [allowed, month, statusFilter, refreshToken]);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    void fetchMonthlyRoster(month, controller.signal)
      .then((roster) => {
        if (controller.signal.aborted) return;
        const flattened = roster.days.flatMap((day) =>
          day.entries
            .filter((entry) => entry.source !== "cancelled")
            .map((entry) => ({
              ...entry,
              date: day.date,
              location: day.location,
            })),
        );
        setRosterEntries(flattened);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setRosterEntries([]);
      });
    return () => controller.abort();
  }, [allowed, month, refreshToken]);

  const refresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  const resetSelections = useCallback(() => {
    setVacatedEntryId("");
    setCoveringStaffId("");
    setSwapEntryA("");
    setSwapEntryB("");
  }, []);

  const handleMonthChange = useCallback((year: number, monthIndex: number) => {
    const next = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    setMonth(next);
    resetSelections();
    setError(null);
    setNotice(null);
  }, [resetSelections]);

  const selectedEntry = useMemo(
    () => rosterEntries.find((entry) => entry.id === vacatedEntryId) ?? null,
    [rosterEntries, vacatedEntryId],
  );
  const swapA = useMemo(
    () => rosterEntries.find((entry) => entry.id === swapEntryA) ?? null,
    [rosterEntries, swapEntryA],
  );
  const swapB = useMemo(
    () => rosterEntries.find((entry) => entry.id === swapEntryB) ?? null,
    [rosterEntries, swapEntryB],
  );

  const coveringOptions = useMemo(
    () =>
      staff.filter((member) =>
        kind === "cover" && selectedEntry
          ? member.id !== selectedEntry.staff_id
          : true,
      ),
    [kind, selectedEntry, staff],
  );

  const buildLegs = useCallback((): ProposeDutyChangeLeg[] | null => {
    if (kind === "cover") {
      if (!vacatedEntryId || !coveringStaffId) return null;
      return [{
        vacated_entry_id: vacatedEntryId,
        covering_staff_id: coveringStaffId,
      }];
    }
    if (kind === "cancellation") {
      if (!vacatedEntryId) return null;
      return [{ vacated_entry_id: vacatedEntryId }];
    }
    if (!swapA || !swapB || swapA.id === swapB.id) return null;
    return [
      {
        vacated_entry_id: swapA.id,
        covering_staff_id: swapB.staff_id,
      },
      {
        vacated_entry_id: swapB.id,
        covering_staff_id: swapA.staff_id,
      },
    ];
  }, [
    coveringStaffId,
    kind,
    swapA,
    swapB,
    vacatedEntryId,
  ]);

  const canSubmitProposal = useMemo(
    () => Boolean(canWriteCover && reason.trim() && buildLegs()),
    [buildLegs, canWriteCover, reason],
  );

  const handlePropose = useCallback(async () => {
    const legs = buildLegs();
    if (!legs || !reason.trim()) return;
    setPending("propose");
    setError(null);
    setNotice(null);
    try {
      const created = await proposeDutyChange({
        kind,
        reason: reason.trim(),
        legs,
      });
      setNotice(
        `Proposed ${KIND_LABELS[created.kind].toLowerCase()} change ${created.id}. `
        + "The live roster is unchanged until an admin approves it.",
      );
      setReason("");
      resetSelections();
      refresh();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(null);
    }
  }, [buildLegs, kind, reason, refresh, resetSelections]);

  const handleDecision = useCallback(
    async (change: DutyChange, action: "approve" | "reject" | "cancel") => {
      setPending(`${action}:${change.id}`);
      setError(null);
      setNotice(null);
      const decisionReason = decisionReasons[change.id]?.trim() || undefined;
      try {
        const updated = action === "approve"
          ? await approveDutyChange(change.id, decisionReason)
          : action === "reject"
            ? await rejectDutyChange(change.id, decisionReason)
            : await cancelDutyChange(change.id, decisionReason);
        setNotice(
          `${KIND_LABELS[updated.kind]} change ${updated.id} is now ${STATUS_LABELS[updated.status].toLowerCase()}.`,
        );
        setDecisionReasons((current) => {
          const next = { ...current };
          delete next[change.id];
          return next;
        });
        refresh();
      } catch (err) {
        setError(toApiError(err));
      } finally {
        setPending(null);
      }
    },
    [decisionReasons, refresh],
  );

  if (!allowed) {
    return (
      <>
        <header className="page-heading">
          <p className="eyebrow">COVER &amp; SWAP</p>
          <h1>Cover and swap ledger</h1>
        </header>
        <section className="workspace-section" aria-labelledby="ledger-denied-heading">
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">Restricted</p>
              <h2 id="ledger-denied-heading">Administrators only</h2>
            </div>
          </div>
          <div className="section-body">
            <p className="read-only-help">
              Proposing and approving cover, swaps and cancellations is an
              administrative action. Ask an administrator if you need a change
              recorded for this month.
            </p>
          </div>
        </section>
      </>
    );
  }

  const busy = pending !== null;

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">COVER &amp; SWAP</p>
        <h1>Cover and swap ledger</h1>
        <p className="page-heading-copy">
          Record cover, reciprocal swap and cancellation changes. A proposal
          never changes the live roster; only an explicit admin approval applies
          it. Every decision stays in the history.
        </p>
      </header>

      <section className="workspace-section" aria-labelledby="ledger-month-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Month</p>
            <h2 id="ledger-month-heading">{monthLabel}</h2>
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
            <div className="control-field ledger-filter-field">
              <label htmlFor="ledger-status-filter">Status filter</label>
              <select
                id="ledger-status-filter"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                disabled={busy}
              >
                <option value="all">All statuses</option>
                <option value="proposed">Proposed</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>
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

      <section className="workspace-section" aria-labelledby="ledger-propose-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">New proposal</p>
            <h2 id="ledger-propose-heading">Propose a change</h2>
            <p className="section-copy">
              Choose the affected duty, the covering staff member and a reason.
              Swap legs are reciprocal: each staff member covers the other&apos;s
              duty.
            </p>
          </div>
        </div>
        <div className="section-body">
          {!canWriteCover && (
            <p className="sheet-notice" role="note">
              This account does not have the cover:write permission. Proposals
              cannot be submitted until the permission is seeded.
            </p>
          )}

          <div className="ledger-form-grid">
            <div className="control-field">
              <label htmlFor="ledger-kind">Change type</label>
              <select
                id="ledger-kind"
                value={kind}
                onChange={(event) => {
                  setKind(event.target.value as DutyChangeKind);
                  resetSelections();
                }}
                disabled={busy}
              >
                <option value="cover">Cover</option>
                <option value="swap">Swap</option>
                <option value="cancellation">Cancellation</option>
              </select>
            </div>

            {kind !== "swap" && (
              <div className="control-field">
                <label htmlFor="ledger-vacated-entry">
                  {kind === "cover" ? "Duty to cover" : "Duty to cancel"}
                </label>
                <select
                  id="ledger-vacated-entry"
                  value={vacatedEntryId}
                  onChange={(event) => {
                    setVacatedEntryId(event.target.value);
                    setCoveringStaffId("");
                  }}
                  disabled={busy}
                >
                  <option value="">Select a duty</option>
                  {rosterEntries.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entryLabel(entry)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kind === "cover" && (
              <div className="control-field">
                <label htmlFor="ledger-covering-staff">Covering staff</label>
                <select
                  id="ledger-covering-staff"
                  value={coveringStaffId}
                  onChange={(event) => setCoveringStaffId(event.target.value)}
                  disabled={busy}
                >
                  <option value="">Select a staff member</option>
                  {coveringOptions.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} · {member.designation}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {kind === "swap" && (
              <>
                <div className="control-field">
                  <label htmlFor="ledger-swap-a">First duty</label>
                  <select
                    id="ledger-swap-a"
                    value={swapEntryA}
                    onChange={(event) => setSwapEntryA(event.target.value)}
                    disabled={busy}
                  >
                    <option value="">Select a duty</option>
                    {rosterEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entryLabel(entry)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="control-field">
                  <label htmlFor="ledger-swap-b">Second duty</label>
                  <select
                    id="ledger-swap-b"
                    value={swapEntryB}
                    onChange={(event) => setSwapEntryB(event.target.value)}
                    disabled={busy}
                  >
                    <option value="">Select a duty</option>
                    {rosterEntries
                      .filter((entry) => entry.id !== swapEntryA)
                      .map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entryLabel(entry)}
                        </option>
                      ))}
                  </select>
                </div>
              </>
            )}

            <div className="control-field ledger-reason-field">
              <label htmlFor="ledger-reason">Reason</label>
              <textarea
                id="ledger-reason"
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why is this change needed?"
                disabled={busy}
              />
            </div>
          </div>

          {kind === "swap" && swapA && swapB && (
            <p className="ledger-swap-preview">
              {swapB.name} will cover {swapA.name}&apos;s {swapA.duty} duty on{" "}
              {formatShortDate(swapA.date)}, and {swapA.name} will cover{" "}
              {swapB.name}&apos;s {swapB.duty} duty on {formatShortDate(swapB.date)}.
            </p>
          )}

          <div className="sheet-actions ledger-actions">
            <button
              type="button"
              className="primary-button"
              onClick={handlePropose}
              disabled={busy || !canSubmitProposal}
            >
              {pending === "propose" ? "Proposing…" : "Propose change"}
            </button>
          </div>
        </div>
      </section>

      <section className="workspace-section" aria-labelledby="ledger-detected-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Patterns</p>
            <h2 id="ledger-detected-heading">Detected swap patterns</h2>
            <p className="section-copy">
              Reciprocal approved covers that match the configured swap
              definition. This is informational only; no repayment is created.
            </p>
          </div>
          <div className="section-context" aria-label="Detected swap count">
            <span>{detectedSwaps.length} patterns</span>
          </div>
        </div>
        <div className="section-body">
          {status === "loading" ? (
            <p className="loading-message">Loading ledger records…</p>
          ) : detectedSwaps.length === 0 ? (
            <p className="loading-message">
              No reciprocal swap patterns detected for {monthLabel}.
            </p>
          ) : (
            <ul className="audit-list">
              {detectedSwaps.map((swap) => (
                <li key={swap.change_ids.join("|")} className="audit-item">
                  <div className="audit-item-main">
                    <span className="audit-action">{swap.summary}</span>
                  </div>
                  <div className="audit-item-meta">
                    <span>Changes {swap.change_ids.join(" and ")}</span>
                  </div>
                  <ul className="ledger-detected-legs">
                    {swap.legs.map((leg) => (
                      <li key={`${leg.staff_id}-${leg.date}`}>
                        {leg.staff_name} covered {leg.covered_staff_name} on{" "}
                        {leg.date} ({leg.duty})
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="workspace-section" aria-labelledby="ledger-records-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">History</p>
            <h2 id="ledger-records-heading">Ledger records</h2>
            <p className="section-copy">
              Every proposal, decision and cancellation for {monthLabel}.
            </p>
          </div>
          <div className="section-context" aria-label="Ledger record count">
            <span>{changes.length} records</span>
          </div>
        </div>
        <div className="section-body">
          {status === "error" && (
            <p className="loading-message">
              The ledger records could not be loaded.
            </p>
          )}

          {status === "idle" && changes.length === 0 && (
            <p className="loading-message">
              No cover, swap or cancellation records for {monthLabel} yet.
            </p>
          )}

          {status === "idle" && changes.length > 0 && (
            <div className="ledger-records">
              {changes.map((change) => {
                const decisionReason = decisionReasons[change.id] ?? "";
                const canAct = canApproveCover
                  && (change.status === "proposed" || change.status === "approved");
                return (
                  <article key={change.id} className="ledger-card">
                    <header className="ledger-card-header">
                      <div>
                        <span className="ledger-kind">{KIND_LABELS[change.kind]}</span>
                        <span className={`ledger-status ledger-status--${change.status}`}>
                          {STATUS_LABELS[change.status]}
                        </span>
                      </div>
                      <span className="audit-target">Record {change.id}</span>
                    </header>

                    <p className="ledger-reason">{change.reason}</p>
                    <p className="audit-item-meta">
                      <span>Requested by {change.requested_by}</span>
                      <span>{formatTimestamp(change.requested_at)}</span>
                    </p>

                    <div className="sheet-table-wrap ledger-legs-wrap">
                      <table className="sheet-table">
                        <caption className="visually-hidden">
                          Affected duties for {KIND_LABELS[change.kind]} {change.id}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Vacated staff</th>
                            <th scope="col">Vacated duty</th>
                            <th scope="col">Date</th>
                            <th scope="col">Location</th>
                            <th scope="col">Covered by</th>
                            <th scope="col">Cover duty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {change.legs.map((leg) => (
                            <tr key={leg.id}>
                              <td>{leg.vacated_staff_name}</td>
                              <td>{leg.vacated_duty}</td>
                              <td>{leg.vacated_date}</td>
                              <td>{leg.vacated_location}</td>
                              <td>{leg.covering_staff_name ?? "—"}</td>
                              <td>{leg.covering_duty ?? "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {change.decision_reason && (
                      <p className="audit-reason">
                        Decision reason: {change.decision_reason}
                      </p>
                    )}

                    {change.decisions.length > 0 && (
                      <ol className="ledger-decisions">
                        {change.decisions.map((decision) => (
                          <li key={decision.id}>
                            <strong>
                              {decision.from_status
                                ? `${STATUS_LABELS[decision.from_status]} → ${STATUS_LABELS[decision.to_status]}`
                                : `Recorded as ${STATUS_LABELS[decision.to_status]}`}
                            </strong>
                            <span>
                              {formatTimestamp(decision.decided_at)} · {decision.decided_by}
                            </span>
                            {decision.reason && <span>{decision.reason}</span>}
                          </li>
                        ))}
                      </ol>
                    )}

                    {change.status === "proposed" || change.status === "approved" ? (
                      canAct ? (
                        <div className="ledger-card-actions">
                          <div className="control-field ledger-decision-field">
                            <label htmlFor={`ledger-decision-${change.id}`}>
                              Decision reason (optional)
                            </label>
                            <input
                              id={`ledger-decision-${change.id}`}
                              type="text"
                              maxLength={1000}
                              value={decisionReason}
                              onChange={(event) =>
                                setDecisionReasons((current) => ({
                                  ...current,
                                  [change.id]: event.target.value,
                                }))
                              }
                              disabled={busy}
                              placeholder="Recorded with the decision"
                            />
                          </div>
                          <div className="sheet-actions">
                            {change.status === "proposed" && (
                              <>
                                <button
                                  type="button"
                                  className="primary-button"
                                  onClick={() => handleDecision(change, "approve")}
                                  disabled={busy}
                                >
                                  {pending === `approve:${change.id}` ? "Approving…" : "Approve"}
                                </button>
                                <button
                                  type="button"
                                  className="secondary-button secondary-button--danger"
                                  onClick={() => handleDecision(change, "reject")}
                                  disabled={busy}
                                >
                                  {pending === `reject:${change.id}` ? "Rejecting…" : "Reject"}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => handleDecision(change, "cancel")}
                              disabled={busy}
                            >
                              {pending === `cancel:${change.id}` ? "Cancelling…" : "Cancel change"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="read-only-help">
                          This account does not have the cover:approve permission.
                        </p>
                      )
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
