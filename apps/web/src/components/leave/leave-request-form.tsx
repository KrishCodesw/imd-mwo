"use client";

import { useId, useState, type FormEvent } from "react";
import { RosterApiError } from "@/lib/api/request";
import {
  createLeaveRequest,
  submitLeaveRequest,
} from "@/lib/leave/api";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { getTodayIso, parseIsoDate } from "@/lib/roster/calendar";
import styles from "./leave-request-form.module.css";

type LeaveRequestFormProps = {
  types: LeaveType[];
  staffId: string | null;
  onSaved: (leave: LeaveRequest) => void;
};

type FieldErrors = {
  type?: string;
  start?: string;
  end?: string;
  reason?: string;
};

const MAX_REASON_LENGTH = 1000;

function toApiError(err: unknown): RosterApiError {
  if (err instanceof RosterApiError) return err;
  return new RosterApiError(String(err ?? "Unknown error"), {
    code: "NETWORK_ERROR",
    status: 0,
  });
}

export function LeaveRequestForm({
  types,
  staffId,
  onSaved,
}: LeaveRequestFormProps) {
  const typeId = useId();
  const startId = useId();
  const endId = useId();
  const reasonId = useId();

  const [type, setType] = useState("");
  const [startDate, setStartDate] = useState(() => getTodayIso());
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<RosterApiError | null>(null);
  const [pendingDraftId, setPendingDraftId] = useState<string | null>(null);

  const disabled = !staffId || submitting;

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (!type) errors.type = "Choose a leave type.";
    if (!startDate || !parseIsoDate(startDate)) {
      errors.start = "Choose a valid start date.";
    }
    if (endDate && (!parseIsoDate(endDate) || endDate < startDate)) {
      errors.end = "End date must be on or after the start date.";
    }
    if (!reason.trim()) {
      errors.reason = "A reason is required.";
    } else if (reason.trim().length > MAX_REASON_LENGTH) {
      errors.reason = `Keep the reason within ${MAX_REASON_LENGTH} characters.`;
    }
    return errors;
  }

  function resetForm() {
    setType("");
    setStartDate(getTodayIso());
    setEndDate("");
    setReason("");
    setFieldErrors({});
    setSubmitError(null);
    setPendingDraftId(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!staffId || submitting) return;

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const created = await createLeaveRequest({
        staff_id: staffId,
        date: startDate,
        end_date: endDate || undefined,
        type,
        remarks: reason.trim(),
      });

      try {
        const submitted = await submitLeaveRequest(created.id);
        onSaved(submitted);
        resetForm();
      } catch (err) {
        setPendingDraftId(created.id);
        setSubmitError(toApiError(err));
        onSaved(created);
      }
    } catch (err) {
      setSubmitError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetrySubmit() {
    if (!pendingDraftId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const submitted = await submitLeaveRequest(pendingDraftId);
      onSaved(submitted);
      resetForm();
    } catch (err) {
      setSubmitError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} noValidate>
      {!staffId ? (
        <p className={styles.notice} role="status">
          This account is not linked to a staff record, so it cannot create a
          leave request. Ask an administrator to link the account to a staff
          member.
        </p>
      ) : null}

      <div className={styles.field}>
        <label htmlFor={typeId}>
          Leave type <span aria-hidden="true">*</span>
        </label>
        <select
          id={typeId}
          value={type}
          disabled={disabled}
          onChange={(event) => {
            setType(event.target.value);
            setFieldErrors((current) => ({ ...current, type: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.type)}
          aria-describedby={fieldErrors.type ? `${typeId}-error` : undefined}
        >
          <option value="">Choose a leave type</option>
          {types.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        {fieldErrors.type ? (
          <p className={styles.fieldError} id={`${typeId}-error`}>
            {fieldErrors.type}
          </p>
        ) : null}
      </div>

      <div className={styles.dateRow}>
        <div className={styles.field}>
          <label htmlFor={startId}>
            Start date <span aria-hidden="true">*</span>
          </label>
          <input
            id={startId}
            type="date"
            value={startDate}
            disabled={disabled}
            onChange={(event) => {
              setStartDate(event.target.value);
              setFieldErrors((current) => ({ ...current, start: undefined }));
            }}
            aria-invalid={Boolean(fieldErrors.start)}
            aria-describedby={fieldErrors.start ? `${startId}-error` : undefined}
          />
          {fieldErrors.start ? (
            <p className={styles.fieldError} id={`${startId}-error`}>
              {fieldErrors.start}
            </p>
          ) : null}
        </div>

        <div className={styles.field}>
          <label htmlFor={endId}>
            End date
          </label>
          <input
            id={endId}
            type="date"
            value={endDate}
            disabled={disabled}
            onChange={(event) => {
              setEndDate(event.target.value);
              setFieldErrors((current) => ({ ...current, end: undefined }));
            }}
            aria-invalid={Boolean(fieldErrors.end)}
            aria-describedby={fieldErrors.end ? `${endId}-error` : undefined}
          />
          {fieldErrors.end ? (
            <p className={styles.fieldError} id={`${endId}-error`}>
              {fieldErrors.end}
            </p>
          ) : null}
        </div>
      </div>

      <p className={styles.formNote}>
        Selecting an end date creates a multi-day leave request covering every
        date from start to end date inclusive.
      </p>

      <div className={styles.field}>
        <label htmlFor={reasonId}>
          Reason <span aria-hidden="true">*</span>
        </label>
        <textarea
          id={reasonId}
          value={reason}
          rows={4}
          maxLength={MAX_REASON_LENGTH}
          disabled={disabled}
          onChange={(event) => {
            setReason(event.target.value);
            setFieldErrors((current) => ({ ...current, reason: undefined }));
          }}
          aria-invalid={Boolean(fieldErrors.reason)}
          aria-describedby={fieldErrors.reason ? `${reasonId}-error` : undefined}
        />
        <div className={styles.fieldMeta}>
          {fieldErrors.reason ? (
            <p className={styles.fieldError} id={`${reasonId}-error`}>
              {fieldErrors.reason}
            </p>
          ) : (
            <span />
          )}
          <span className={styles.counter}>
            {reason.length}/{MAX_REASON_LENGTH}
          </span>
        </div>
      </div>

      {submitError ? (
        <div className={styles.error} role="alert">
          <p>{submitError.message}</p>
          {pendingDraftId ? (
            <p>
              The request was saved as a draft but could not be submitted. Retry
              the submit step; do not create the request again.
            </p>
          ) : null}
          {submitError.code === "LEAVE_TYPE_NOT_ACTIVE" ? (
            <p>The selected leave type is no longer active.</p>
          ) : null}
        </div>
      ) : null}

      <div className={styles.actions}>
        <button
          type="submit"
          className={styles.primaryButton}
          disabled={disabled}
        >
          {submitting ? "Submitting…" : "Submit leave request"}
        </button>
        {pendingDraftId ? (
          <button
            type="button"
            className={styles.secondaryButton}
            disabled={submitting}
            onClick={handleRetrySubmit}
          >
            Retry submit
          </button>
        ) : null}
      </div>
    </form>
  );
}
