"use client";

import { useEffect, useState } from "react";
import type { RosterApiError } from "@/lib/api/request";
import { fetchLeaveBalance } from "@/lib/leave/api";
import {
  CANCELLABLE_LEAVE_STATUSES,
  type LeaveBalance,
  type LeaveRequest,
  type LeaveStatus,
  type LeaveType,
} from "@/lib/leave/types";
import {
  leaveStatusIcon,
  leaveStatusLabel,
  leaveStatusTone,
  leaveTypeLabel,
} from "@/lib/leave/status";
import { formatLongDate } from "@/lib/roster/calendar";
import styles from "./leave-request-form.module.css";

type LeaveHistoryProps = {
  leaves: LeaveRequest[];
  types: LeaveType[];
  loading: boolean;
  error: RosterApiError | null;
  hasStaffRecord: boolean;
  cancellingId: string | null;
  submittingDraftId: string | null;
  onRefresh: () => void;
  onCancel: (leave: LeaveRequest) => void;
  onSubmitDraft: (leave: LeaveRequest) => void;
};

function toneClass(status: LeaveStatus): string {
  return styles[`tone-${leaveStatusTone(status)}`] ?? "";
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function LeaveHistory({
  leaves,
  types,
  loading,
  error,
  hasStaffRecord,
  cancellingId,
  submittingDraftId,
  onRefresh,
  onCancel,
  onSubmitDraft,
}: LeaveHistoryProps) {
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [balances, setBalances] = useState<LeaveBalance[] | null>(null);

  useEffect(() => {
    if (!hasStaffRecord) return;
    void fetchLeaveBalance()
      .then((response: { balances: LeaveBalance[] }) => {
        setBalances(response.balances);
      })
      .catch(() => {
        setBalances([]);
      });
  }, [hasStaffRecord]);

  return (
    <section className={styles.history} aria-labelledby="leave-history-heading">
      <div className={styles.historyHeader}>
        <div>
          <h3 className={styles.historyTitle} id="leave-history-heading">
            My leave history
          </h3>
          <p className={styles.historyCopy}>
            Requests created by this account.
          </p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={loading || !hasStaffRecord}
          onClick={onRefresh}
        >
          Refresh
        </button>
      </div>

      {!hasStaffRecord ? (
        <p className={styles.notice} role="status">
          This account is not linked to a staff record, so it has no leave
          history. An administrator can link the account to a staff member.
        </p>
      ) : error ? (
        <div className={styles.error} role="alert">
          <p>{error.message}</p>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={onRefresh}
          >
            Retry
          </button>
        </div>
      ) : loading ? (
        <p className={styles.historyEmpty} aria-live="polite">
          Loading leave requests…
        </p>
      ) : (
        <>
          {balances !== null && balances.length > 0 && (
            <div className={styles.historyMeta}>
              <h4 className={styles.historyType}>Leave balances</h4>
              <dl className={styles.historyMeta}>
                {balances.map((b) => {
                  const type = types.find((t) => t.code === b.leave_type);
                  return (
                    <div key={`${b.leave_type}-${b.year}`}>
                      <dt>
                        {type ? type.label : b.leave_type} ({b.year})
                      </dt>
                      <dd>{b.balance}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
          {leaves.length === 0 ? (
            <p className={styles.historyEmpty}>
              No leave requests have been created by this account.
            </p>
          ) : (
            <ul className={styles.historyList}>
              {leaves.map((leave) => {
                const cancellable = CANCELLABLE_LEAVE_STATUSES.includes(
                  leave.status,
                );
                const confirming = confirmCancelId === leave.id;
                const cancelling = cancellingId === leave.id;
                const submitting = submittingDraftId === leave.id;

                return (
                  <li key={leave.id} className={styles.historyItem}>
                    <div className={styles.historyItemHeader}>
                      <div>
                        <p className={styles.historyType}>
                          {leaveTypeLabel(leave.type, types)}
                        </p>
                        <p className={styles.historyDate}>
                          {leave.end_date
                            ? `${formatLongDate(leave.date)} – ${formatLongDate(leave.end_date)}`
                            : formatLongDate(leave.date)}
                        </p>
                      </div>
                      <span
                        className={`${styles.statusBadge} ${toneClass(leave.status)}`}
                      >
                        <span aria-hidden="true">
                          {leaveStatusIcon(leave.status)}
                        </span>
                        {leaveStatusLabel(leave.status)}
                      </span>
                    </div>

                    {leave.remarks ? (
                      <p className={styles.historyReason}>{leave.remarks}</p>
                    ) : null}

                    <dl className={styles.historyMeta}>
                      <div>
                        <dt>Applied</dt>
                        <dd>{formatDateTime(leave.applied_at)}</dd>
                      </div>
                      <div>
                        <dt>Decision</dt>
                        <dd>{formatDateTime(leave.decided_at)}</dd>
                      </div>
                      {leave.decision_reason ? (
                        <div>
                          <dt>Decision note</dt>
                          <dd>{leave.decision_reason}</dd>
                        </div>
                      ) : null}
                      {leave.vacated_duty ? (
                        <div>
                          <dt>Vacated duty</dt>
                          <dd>{leave.vacated_duty}</dd>
                        </div>
                      ) : null}
                    </dl>

                    {leave.status === "draft" || cancellable ? (
                      <div className={styles.historyActions}>
                        {leave.status === "draft" ? (
                          <button
                            type="button"
                            className={styles.primaryButton}
                            disabled={submitting}
                            onClick={() => onSubmitDraft(leave)}
                          >
                            {submitting ? "Submitting…" : "Submit draft"}
                          </button>
                        ) : null}

                        {cancellable ? (
                          confirming ? (
                            <>
                              <button
                                type="button"
                                className={styles.dangerButton}
                                disabled={cancelling}
                                onClick={() => onCancel(leave)}
                              >
                                {cancelling ? "Cancelling…" : "Confirm cancel"}
                              </button>
                              <button
                                type="button"
                                className={styles.secondaryButton}
                                onClick={() => setConfirmCancelId(null)}
                              >
                                Keep request
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              onClick={() => setConfirmCancelId(leave.id)}
                            >
                              Cancel request
                            </button>
                          )
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
