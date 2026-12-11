import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthConfig } from "../config.js";

const REFRESH_COOKIE_PATH = "/api/auth";

export function setRefreshCookie(
  reply: FastifyReply,
  rawToken: string,
  expiresAt: Date,
  config: AuthConfig,
  now: Date = new Date(),
): void {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
  reply.setCookie(config.cookieName, rawToken, {
    path: REFRESH_COOKIE_PATH,
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    maxAge,
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  });
}

export function clearRefreshCookie(reply: FastifyReply, config: AuthConfig): void {
  reply.clearCookie(config.cookieName, {
    path: REFRESH_COOKIE_PATH,
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
  });
}

export function readRefreshCookie(request: FastifyRequest, config: AuthConfig): string | undefined {
  return request.cookies?.[config.cookieName];
}
