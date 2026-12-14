"use client";

import type { RosterApiError } from "@/lib/api/request";
import { getLeaveDates } from "@/lib/leave/calendar";
import {
  isPendingLeave,
  leaveStatusIcon,
  leaveStatusLabel,
  leaveStatusTone,
  leaveTypeLabel,
} from "@/lib/leave/status";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { formatLongDate } from "@/lib/roster/calendar";
import styles from "./leave-calendar.module.css";

type LeaveEventDetailProps = {
  leave: LeaveRequest;
  types: LeaveType[];
  canApprove: boolean;
  actionStatus: "idle" | "saving";
  actionError: RosterApiError | null;
  onApprove: () => void;
  onReject: () => void;
};

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function actionErrorMessage(error: RosterApiError): string {
  if (error.code === "AMBIGUOUS_VACATED_DUTY") {
    return "Multiple duties exist for this staff member on this date. The admin must resolve the roster before the leave decision can be recorded.";
  }
  if (error.code === "INVALID_TRANSITION") {
    return error.message;
  }
  return error.message || "The leave request could not be updated.";
}

export function LeaveEventDetail({
  leave,
  types,
  canApprove,
  actionStatus,
  actionError,
  onApprove,
  onReject,
}: LeaveEventDetailProps) {
  const dates = getLeaveDates(leave);
  const typeLabel = leaveTypeLabel(leave.type, types);
  const tone = leaveStatusTone(leave.status);
  const pending = isPendingLeave(leave.status);

  return (
    <div className={styles.detail}>
      <div className={styles.detailHeader}>
        <div>
          <p className={styles.detailEyebrow}>Leave request</p>
          <h3 className={styles.detailName}>{leave.staff_name}</h3>
          <p className={styles.detailType}>{typeLabel}</p>
        </div>
        <span className={`${styles.statusBadge} ${styles[`tone-${tone}`] ?? ""}`}>
          <span aria-hidden="true">{leaveStatusIcon(leave.status)}</span>
          {leaveStatusLabel(leave.status)}
        </span>
      </div>

      <dl className={styles.detailList}>
        <div className={styles.detailRow}>
          <dt>Leave date</dt>
          <dd>{dates.map((date) => formatLongDate(date)).join(", ")}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Calendar days</dt>
          <dd>
            {dates.length} {dates.length === 1 ? "day" : "days"}
          </dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Reason</dt>
          <dd>{leave.remarks?.trim() ? leave.remarks : "—"}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Applied</dt>
          <dd>{formatDateTime(leave.applied_at)}</dd>
        </div>
        <div className={styles.detailRow}>
          <dt>Decision</dt>
          <dd>
            {leave.decided_at
              ? formatDateTime(leave.decided_at)
              : pending
                ? "Awaiting an admin decision"
                : "—"}
          </dd>
        </div>
        {leave.decision_reason ? (
          <div className={styles.detailRow}>
            <dt>Decision note</dt>
            <dd>{leave.decision_reason}</dd>
          </div>
        ) : null}
        <div className={styles.detailRow}>
          <dt>Vacated duty</dt>
          <dd>
            {leave.vacated_duty ?? "No duty was recorded for this staff member on this date."}
          </dd>
        </div>
      </dl>

      <section className={styles.timeline} aria-labelledby="leave-timeline-heading">
        <h4 className={styles.timelineTitle} id="leave-timeline-heading">
          Timeline
        </h4>
        {leave.decisions.length === 0 ? (
          <p className={styles.timelineEmpty}>No decisions recorded yet.</p>
        ) : (
          <ol className={styles.timelineList}>
            {leave.decisions.map((decision) => (
              <li key={decision.id} className={styles.timelineItem}>
                <span className={styles.timelineStatus}>
                  {leaveStatusLabel(decision.from_status)} →{" "}
                  {leaveStatusLabel(decision.to_status)}
                </span>
                <span className={styles.timelineMeta}>
                  {formatDateTime(decision.decided_at)}
                  {decision.reason ? ` · ${decision.reason}` : ""}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {actionError ? (
        <p className={styles.actionError} role="alert">
          {actionErrorMessage(actionError)}
        </p>
      ) : null}

      {canApprove ? (
        pending ? (
          <div className={styles.detailActions}>
            <button
              type="button"
              className={styles.primaryButton}
              disabled={actionStatus === "saving"}
              onClick={onApprove}
            >
              {actionStatus === "saving" ? "Saving…" : "Approve"}
            </button>
            <button
              type="button"
              className={styles.dangerButton}
              disabled={actionStatus === "saving"}
              onClick={onReject}
            >
              {actionStatus === "saving" ? "Saving…" : "Reject"}
            </button>
          </div>
        ) : (
          <p className={styles.detailNote}>
            Only pending requests can be approved or rejected.
          </p>
        )
      ) : null}

      <p className={styles.detailNote}>
        Approving leave records the vacated duty against the request. It does not
        change the duty roster automatically.
      </p>
    </div>
  );
}
