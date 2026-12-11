"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequestWithAuth, RosterApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/provider";
import type { AuthSessionInfo } from "@/lib/auth/types";

type LoadStatus = "loading" | "ready" | "error";

function formatDateTime(value: string | null): string {
  if (!value) return "Not recorded";
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function describeAgent(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  return userAgent.length > 90 ? `${userAgent.slice(0, 87)}…` : userAgent;
}

/** Lists the signed-in user's sessions and lets them revoke any other one. */
export function SessionsPanel() {
  const { user, logoutEverywhere } = useAuth();
  const router = useRouter();
  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);

  const requestSessions = useCallback(
    () =>
      apiRequestWithAuth<{ sessions: AuthSessionInfo[] }>(
        "/api/auth/sessions",
      ),
    [],
  );

  useEffect(() => {
    let active = true;

    requestSessions()
      .then((body) => {
        if (!active) return;
        setSessions(body.sessions);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof RosterApiError
            ? err.message
            : "Unable to load your sessions.",
        );
        setStatus("error");
      });

    return () => {
      active = false;
    };
  }, [requestSessions]);

  const loadSessions = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const body = await requestSessions();
      setSessions(body.sessions);
      setStatus("ready");
    } catch (err) {
      setError(
        err instanceof RosterApiError
          ? err.message
          : "Unable to load your sessions.",
      );
      setStatus("error");
    }
  }, [requestSessions]);

  async function handleRevoke(session: AuthSessionInfo) {
    setBusyId(session.id);
    setError(null);
    try {
      await apiRequestWithAuth<void>(
        `/api/auth/sessions/${encodeURIComponent(session.id)}`,
        { method: "DELETE" },
      );
      setSessions((current) =>
        current.filter((item) => item.id !== session.id),
      );
    } catch (err) {
      setError(
        err instanceof RosterApiError
          ? err.message
          : "Unable to revoke that session.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleSignOutEverywhere() {
    setSigningOutAll(true);
    setError(null);
    try {
      await logoutEverywhere();
      router.replace("/login");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof RosterApiError
          ? err.message
          : "Unable to sign out of all sessions.",
      );
      setSigningOutAll(false);
    }
  }

  return (
    <>
      <section className="workspace-section" aria-labelledby="account-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Account</p>
            <h2 id="account-heading">Signed-in account</h2>
            <p className="section-copy">
              Your access token is held in memory and renewed from a secure
              cookie. Signing out clears this browser session.
            </p>
          </div>
        </div>
        <div className="section-body">
          <dl className="account-summary">
            <div>
              <dt>Name</dt>
              <dd>{user?.name ?? "Not provided"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user?.email}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{user?.role === "ADMIN" ? "Administrator" : "Employee"}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="workspace-section" aria-labelledby="sessions-heading">
        <div className="section-heading">
          <div>
            <p className="section-eyebrow">Security</p>
            <h2 id="sessions-heading">Active sessions</h2>
            <p className="section-copy">
              Each sign-in creates one session. Revoke anything you do not
              recognise.
            </p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={loadSessions}
            disabled={status === "loading" || signingOutAll}
          >
            Refresh
          </button>
        </div>
        <div className="section-body">
          {error ? (
            <p className="error-message" role="alert">
              {error}
            </p>
          ) : null}

          {status === "loading" ? (
            <p className="loading-message">Loading your sessions…</p>
          ) : null}

          {status === "error" ? (
            <button
              type="button"
              className="primary-button"
              onClick={loadSessions}
            >
              Retry
            </button>
          ) : null}

          {status === "ready" && sessions.length === 0 ? (
            <p className="empty-state">No active sessions were found.</p>
          ) : null}

          {status === "ready" && sessions.length > 0 ? (
            <ul className="session-list">
              {sessions.map((session) => (
                <li className="session-item" key={session.id}>
                  <div className="session-meta">
                    <span className="session-title">
                      {describeAgent(session.user_agent)}
                      {session.is_current ? (
                        <span className="session-badge">This browser</span>
                      ) : null}
                    </span>
                    <span className="session-detail">
                      Signed in {formatDateTime(session.created_at)}
                    </span>
                    <span className="session-detail">
                      Last used {formatDateTime(session.last_used_at)} · Expires{" "}
                      {formatDateTime(session.expires_at)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => handleRevoke(session)}
                    disabled={
                      session.is_current ||
                      busyId === session.id ||
                      signingOutAll
                    }
                  >
                    {busyId === session.id ? "Revoking…" : "Revoke"}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="session-actions">
            <button
              type="button"
              className="secondary-button secondary-button--danger"
              onClick={handleSignOutEverywhere}
              disabled={signingOutAll}
            >
              {signingOutAll ? "Signing out…" : "Sign out of all sessions"}
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
