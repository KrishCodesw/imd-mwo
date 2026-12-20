"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { RosterApiError } from "@/lib/api/request";
import {
  loginRequest,
  logoutAllRequest,
  logoutRequest,
} from "./client";
import { refreshSession } from "./session";
import {
  clearSession,
  getAccessToken,
  getServerSnapshot,
  getSnapshot,
  setSession,
  subscribe,
} from "./store";
import {
  hasPermission,
  PERMISSIONS,
  type AuthUser,
} from "./types";

export type AuthStatus = "loading" | "authenticated" | "anonymous";

export type AuthContextValue = {
  user: AuthUser | null;
  status: AuthStatus;
  canWriteRoster: boolean;
  canWriteLeave: boolean;
  canApproveLeave: boolean;
  canWriteAttendance: boolean;
  canReadCover: boolean;
  canWriteCover: boolean;
  canApproveCover: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Provides the in-memory session to the whole app. On mount it attempts a
 * single refresh so a returning browser is signed in from its HttpOnly cookie.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const snapshot = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    let active = true;
    refreshSession().finally(() => {
      if (active) setBootstrapping(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await loginRequest(email, password);
    setSession(session);
    return session.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest(getAccessToken());
    } finally {
      clearSession();
    }
  }, []);

  const logoutEverywhere = useCallback(async () => {
    try {
      await logoutAllRequest(getAccessToken());
    } catch (err) {
      if (!(err instanceof RosterApiError) || err.status !== 401) throw err;
      const session = await refreshSession();
      if (!session) throw err;
      await logoutAllRequest(session.access_token);
    }
    clearSession();
  }, []);

  const status: AuthStatus = bootstrapping
    ? "loading"
    : snapshot.user
      ? "authenticated"
      : "anonymous";

  const value = useMemo<AuthContextValue>(
    () => ({
      user: snapshot.user,
      status,
      canWriteRoster: hasPermission(snapshot.user, PERMISSIONS.ROSTER_WRITE),
      canWriteLeave: hasPermission(snapshot.user, PERMISSIONS.LEAVE_WRITE),
      canApproveLeave: hasPermission(snapshot.user, PERMISSIONS.LEAVE_APPROVE),
      canWriteAttendance: hasPermission(
        snapshot.user,
        PERMISSIONS.ATTENDANCE_WRITE,
      ),
      canReadCover: hasPermission(snapshot.user, PERMISSIONS.COVER_READ),
      canWriteCover: hasPermission(snapshot.user, PERMISSIONS.COVER_WRITE),
      canApproveCover: hasPermission(snapshot.user, PERMISSIONS.COVER_APPROVE),
      login,
      logout,
      logoutEverywhere,
    }),
    [snapshot.user, status, login, logout, logoutEverywhere],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return context;
}
