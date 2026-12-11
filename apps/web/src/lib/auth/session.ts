"use client";

import { refreshRequest } from "./client";
import { clearSession, setSession } from "./store";
import type { AuthSession } from "./types";

/**
 * Restores or renews the session from the HttpOnly refresh cookie.
 *
 * Concurrent callers (app boot and several 401 retries) share one request, so
 * the refresh token is only rotated once. A failed refresh clears the local
 * session and resolves to `null`; callers decide whether to redirect.
 */

let pendingRefresh: Promise<AuthSession | null> | null = null;

/**
 * The DOM types model the lock callback as synchronous even though browsers
 * flatten a returned promise. This narrow view lets the refresh promise be
 * returned from inside the lock.
 */
type LockManagerLike = {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
};

/**
 * Refresh tokens rotate on every use and reuse revokes the family, so two tabs
 * refreshing at the same moment would sign each other out. The Web Locks API
 * serialises refresh across tabs when the browser provides it.
 */
function requestRefresh(): Promise<AuthSession> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    const locks = navigator.locks as unknown as LockManagerLike;
    return locks.request("mwo-auth-refresh", () => refreshRequest());
  }
  return refreshRequest();
}

export function refreshSession(): Promise<AuthSession | null> {
  if (pendingRefresh) return pendingRefresh;

  pendingRefresh = requestRefresh()
    .then((session) => {
      setSession(session);
      return session;
    })
    .catch(() => {
      clearSession();
      return null;
    })
    .finally(() => {
      pendingRefresh = null;
    });

  return pendingRefresh;
}
