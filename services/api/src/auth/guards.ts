import type { FastifyReply, FastifyRequest } from "fastify";
import { sendError, sendUnauthorized } from "../http/errors.js";
import type { AuthService } from "./service.js";
import { AccessTokenExpiredError } from "./tokens.js";
import { toAuthUser } from "./types.js";

export type AuthGuards = ReturnType<typeof createAuthGuards>;

export function createAuthGuards(service: AuthService) {
  async function authenticate(request: FastifyRequest, reply: FastifyReply) {
    const header = request.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return sendUnauthorized(reply, "AUTH_REQUIRED", "Authentication is required.");
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      return sendUnauthorized(reply, "AUTH_REQUIRED", "Authentication is required.");
    }

    let payload;
    try {
      payload = await service.verifyToken(token);
    } catch (error) {
      if (error instanceof AccessTokenExpiredError) {
        return sendUnauthorized(reply, "ACCESS_TOKEN_EXPIRED", "The access token has expired.");
      }
      return sendUnauthorized(reply, "ACCESS_TOKEN_INVALID", "The access token is not valid.");
    }

    const session = await service.findSessionForAuth(payload.sid);
    if (!session || session.userId !== payload.sub) {
      return sendUnauthorized(reply, "SESSION_REVOKED", "The session is no longer valid.");
    }
    if (session.revokedAt) {
      return sendUnauthorized(reply, "SESSION_REVOKED", "The session is no longer valid.");
    }
    if (session.expiresAt.getTime() <= service.clock().getTime()) {
      return sendUnauthorized(reply, "SESSION_EXPIRED", "The session has expired.");
    }
    if (!session.user.isActive) {
      return sendUnauthorized(reply, "SESSION_REVOKED", "The session is no longer valid.");
    }

    request.auth = {
      user: toAuthUser(session.user),
      sessionId: session.id,
    };
  }

  function requirePermission(permission: string) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const auth = request.auth;
      if (!auth) {
        return sendUnauthorized(reply, "AUTH_REQUIRED", "Authentication is required.");
      }
      if (!auth.user.permissions.includes(permission)) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
    };
  }

  function requireAnyPermission(permissions: string[]) {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      const auth = request.auth;
      if (!auth) {
        return sendUnauthorized(reply, "AUTH_REQUIRED", "Authentication is required.");
      }
      if (!permissions.some((permission) => auth.user.permissions.includes(permission))) {
        return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
      }
    };
  }

  return {
    authenticate,
    requirePermission,
    requireAnyPermission,
  };
}
