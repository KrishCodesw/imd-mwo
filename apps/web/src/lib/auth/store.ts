/**
 * In-memory access-token store.
 *
 * The access token and the signed-in user live in module state only. Nothing is
 * written to localStorage or sessionStorage, so a page reload starts empty and
 * the session is restored from the HttpOnly refresh cookie instead.
 */

import type { AuthSession, AuthUser } from "./types";

export type AuthSnapshot = {
  accessToken: string | null;
  user: AuthUser | null;
};

const EMPTY_SNAPSHOT: AuthSnapshot = Object.freeze({
  accessToken: null,
  user: null,
});

let snapshot: AuthSnapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Current snapshot for `useSyncExternalStore`. */
export function getSnapshot(): AuthSnapshot {
  return snapshot;
}

/** Server snapshot used during SSR: always signed out. */
export function getServerSnapshot(): AuthSnapshot {
  return EMPTY_SNAPSHOT;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAccessToken(): string | null {
  return snapshot.accessToken;
}

export function getCurrentUser(): AuthUser | null {
  return snapshot.user;
}

/** Stores a freshly issued session from login or refresh. */
export function setSession(session: AuthSession): void {
  snapshot = {
    accessToken: session.access_token,
    user: session.user,
  };
  emit();
}

/** Replaces the user without touching the access token. */
export function setUser(user: AuthUser | null): void {
  snapshot = {
    accessToken: snapshot.accessToken,
    user,
  };
  emit();
}

/** Forgets the session locally. The refresh cookie is cleared by the API. */
export function clearSession(): void {
  if (snapshot === EMPTY_SNAPSHOT) return;
  snapshot = EMPTY_SNAPSHOT;
  emit();
}
