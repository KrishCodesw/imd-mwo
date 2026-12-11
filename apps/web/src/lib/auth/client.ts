"use client";

import { apiRequest } from "@/lib/api/request";
import type { AuthSession } from "./types";

/**
 * Auth endpoints. These callers never add a stored access token, except for the
 * authenticated endpoints which receive it explicitly. Refresh is handled by
 * `session.ts` so a bearer token cannot be attached to the login request.
 */

export function loginRequest(
  email: string,
  password: string,
  signal?: AbortSignal,
): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    token: null,
    signal,
  });
}

export function refreshRequest(signal?: AbortSignal): Promise<AuthSession> {
  return apiRequest<AuthSession>("/api/auth/refresh", {
    method: "POST",
    token: null,
    signal,
  });
}

export function logoutRequest(
  accessToken: string | null,
  signal?: AbortSignal,
): Promise<void> {
  return apiRequest<void>("/api/auth/logout", {
    method: "POST",
    token: accessToken,
    signal,
  });
}

export function logoutAllRequest(
  accessToken: string | null,
  signal?: AbortSignal,
): Promise<void> {
  return apiRequest<void>("/api/auth/logout-all", {
    method: "POST",
    token: accessToken,
    signal,
  });
}

