"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/provider";
import { RosterApiError } from "@/lib/api/request";
import {
  cancelLeaveRequest,
  fetchLeaveRequests,
  fetchLeaveTypes,
  submitLeaveRequest,
} from "@/lib/leave/api";
import type { LeaveRequest, LeaveType } from "@/lib/leave/types";
import { LeaveHistory } from "./leave-history";
import { LeaveRequestForm } from "./leave-request-form";
import styles from "./leave-request-form.module.css";

function toApiError(err: unknown): RosterApiError {
  if (err instanceof RosterApiError) return err;
  return new RosterApiError(String(err ?? "Unknown error"), {
    code: "NETWORK_ERROR",
    status: 0,
  });
}

export function LeaveRequestsWorkspace() {
  const { user } = useAuth();
  const staffId = user?.staff_id ?? null;

  const [types, setTypes] = useState<LeaveType[]>([]);
  const [typesStatus, setTypesStatus] = useState<"loading" | "idle" | "error">(
    "loading",
  );
  const [typesToken, setTypesToken] = useState(0);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(Boolean(staffId));
  const [error, setError] = useState<RosterApiError | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [submittingDraftId, setSubmittingDraftId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();

    const loadTypes = async () => {
      setTypesStatus("loading");
      try {
        const loaded = await fetchLeaveTypes(controller.signal);
        if (controller.signal.aborted) return;
        setTypes(loaded);
        setTypesStatus("idle");
      } catch {
        if (controller.signal.aborted) return;
        setTypesStatus("error");
      }
    };

    void loadTypes();
    return () => controller.abort();
  }, [typesToken]);

  useEffect(() => {
    const controller = new AbortController();

    const load = async () => {
      if (!staffId) {
        setLoading(false);
        setLeaves([]);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const loaded = await fetchLeaveRequests({ staffId }, controller.signal);
        if (controller.signal.aborted) return;
        setLeaves(loaded);
        setLoading(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(toApiError(err));
        setLoading(false);
      }
    };

    void load();
    return () => controller.abort();
  }, [staffId, refreshToken]);

  const refresh = useCallback(() => {
    setRefreshToken((token) => token + 1);
  }, []);

  const replaceLeave = useCallback((updated: LeaveRequest) => {
    setLeaves((current) => {
      const exists = current.some((leave) => leave.id === updated.id);
      if (!exists) return [updated, ...current];
      return current.map((leave) =>
        leave.id === updated.id ? updated : leave,
      );
    });
  }, []);

  const handleSaved = useCallback(
    (saved: LeaveRequest) => {
      replaceLeave(saved);
      refresh();
    },
    [refresh, replaceLeave],
  );

  const handleCancel = useCallback(
    async (leave: LeaveRequest) => {
      setCancellingId(leave.id);
      setError(null);
      try {
        const updated = await cancelLeaveRequest(leave.id);
        replaceLeave(updated);
        refresh();
      } catch (err) {
        setError(toApiError(err));
      } finally {
        setCancellingId(null);
      }
    },
    [refresh, replaceLeave],
  );

  const handleSubmitDraft = useCallback(
    async (leave: LeaveRequest) => {
      setSubmittingDraftId(leave.id);
      setError(null);
      try {
        const updated = await submitLeaveRequest(leave.id);
        replaceLeave(updated);
        refresh();
      } catch (err) {
        setError(toApiError(err));
      } finally {
        setSubmittingDraftId(null);
      }
    },
    [refresh, replaceLeave],
  );

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow">
          {user?.role === "EMPLOYEE" ? "EMPLOYEE" : "ADMIN"} · LEAVE
        </p>
        <h1>My leave</h1>
        <p className="page-heading-copy">
          Request leave and review the requests created by this account. The
          system records requests; it does not change the duty roster.
        </p>
      </header>

      <div className={styles.requestsLayout}>
        <section
          className="workspace-section"
          aria-labelledby="leave-request-heading"
        >
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">New request</p>
              <h2 id="leave-request-heading">Request leave</h2>
              <p className="section-copy">
                Choose a leave type, start date and reason. Your request is
                created as a draft and then submitted for an admin decision.
              </p>
            </div>
          </div>
          <div className="section-body">
            {typesStatus === "error" ? (
              <div className={styles.error} role="alert">
                <p>
                  Unable to load the leave types. The form stays available, but
                  a request cannot be submitted until an active type loads.
                </p>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => setTypesToken((token) => token + 1)}
                >
                  Retry
                </button>
              </div>
            ) : typesStatus === "loading" ? (
              <p className={styles.historyEmpty} aria-live="polite">
                Loading leave types…
              </p>
            ) : null}
            <LeaveRequestForm
              types={types}
              staffId={staffId}
              onSaved={handleSaved}
            />
          </div>
        </section>

        <section
          className="workspace-section"
          aria-labelledby="leave-history-section-heading"
        >
          <div className="section-heading">
            <div>
              <p className="section-eyebrow">History</p>
              <h2 id="leave-history-section-heading">Requests</h2>
            </div>
          </div>
          <div className="section-body">
            <LeaveHistory
              leaves={leaves}
              types={types}
              loading={loading}
              error={error}
              hasStaffRecord={Boolean(staffId)}
              cancellingId={cancellingId}
              submittingDraftId={submittingDraftId}
              onRefresh={refresh}
              onCancel={handleCancel}
              onSubmitDraft={handleSubmitDraft}
            />
          </div>
        </section>
      </div>
    </>
  );
}
