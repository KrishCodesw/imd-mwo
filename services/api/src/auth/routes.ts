import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { AppError, sendError, sendUnauthorized, sendValidationError } from "../http/errors.js";
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from "./cookies.js";
import type { AuthGuards } from "./guards.js";
import { PERMISSIONS } from "./rbac.js";
import type { AuthService, SessionWithUser } from "./service.js";
import type { UserWithRole } from "./types.js";
import { toAuthUser, toAuthUserJson } from "./types.js";

const loginBodySchema = z.object({
  email: z.string().trim().min(3).max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "email must be valid"),
  password: z.string().min(1).max(256),
}).strict();

const sessionParamsSchema = z.object({
  sessionId: z.string().min(1),
});

const loginBodyJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["email", "password"],
  properties: {
    email: { type: "string", format: "email", maxLength: 254 },
    password: { type: "string", minLength: 1, maxLength: 256 },
  },
};

const userJsonSchema = {
  type: "object",
  required: ["id", "email", "role", "permissions"],
  properties: {
    id: { type: "string" },
    email: { type: "string" },
    name: { type: ["string", "null"] },
    role: { type: "string", enum: ["ADMIN", "EMPLOYEE"] },
    permissions: { type: "array", items: { type: "string" } },
    staff_id: { type: ["string", "null"] },
  },
};

const authResponseJsonSchema = {
  type: "object",
  required: ["access_token", "token_type", "expires_in", "user"],
  properties: {
    access_token: { type: "string" },
    token_type: { type: "string", const: "Bearer" },
    expires_in: { type: "integer" },
    user: userJsonSchema,
  },
};

const errorJsonSchema = {
  type: "object",
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      properties: {
        code: { type: "string" },
        message: { type: "string" },
        details: {
          type: "array",
          items: {
            type: "object",
            properties: {
              path: { type: "string" },
              message: { type: "string" },
            },
          },
        },
      },
    },
  },
};

function noStore(reply: FastifyReply) {
  reply.header("Cache-Control", "no-store");
}

function sessionMetadata(request: FastifyRequest) {
  const userAgent = request.headers["user-agent"];
  return {
    userAgent: typeof userAgent === "string" ? userAgent : undefined,
    ipAddress: request.ip || undefined,
  };
}

function assertTrustedOrigin(request: FastifyRequest, service: AuthService): void {
  const source = request.headers.origin ?? request.headers.referer;
  if (source === undefined) return;
  if (source === "null") {
    throw new AppError(403, "CSRF_ORIGIN_REJECTED", "The request origin is not allowed.");
  }

  let origin: string;
  try {
    origin = new URL(source).origin;
  } catch {
    throw new AppError(403, "CSRF_ORIGIN_REJECTED", "The request origin is not allowed.");
  }

  if (!service.config.corsOrigins.includes(origin)) {
    throw new AppError(403, "CSRF_ORIGIN_REJECTED", "The request origin is not allowed.");
  }
}

function requireJsonContentType(request: FastifyRequest, reply: FastifyReply) {
  const contentType = request.headers["content-type"];
  if (typeof contentType !== "string" || !contentType.toLowerCase().includes("application/json")) {
    return sendError(reply, 415, "UNSUPPORTED_MEDIA_TYPE", "The request must use application/json.");
  }
  return undefined;
}

function authResponse(
  user: UserWithRole,
  accessToken: string,
  expiresIn: number,
) {
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: expiresIn,
    user: toAuthUserJson(toAuthUser(user)),
  };
}

function refreshError(
  reply: FastifyReply,
  service: AuthService,
  kind: "invalid" | "expired" | "reused" | "revoked",
) {
  clearRefreshCookie(reply, service.config.auth);
  noStore(reply);
  switch (kind) {
    case "expired":
      return sendUnauthorized(reply, "SESSION_EXPIRED", "The session has expired.");
    case "reused":
      return sendUnauthorized(reply, "REFRESH_TOKEN_REUSED", "The refresh token has already been used.");
    case "revoked":
      return sendUnauthorized(reply, "SESSION_REVOKED", "The session is no longer valid.");
    default:
      return sendUnauthorized(reply, "REFRESH_TOKEN_INVALID", "The refresh token is not valid.");
  }
}

function sessionJson(session: SessionWithUser | Awaited<ReturnType<AuthService["listSessions"]>>[number], currentSessionId: string) {
  return {
    id: session.id,
    created_at: session.createdAt.toISOString(),
    last_used_at: session.lastUsedAt?.toISOString() ?? null,
    expires_at: session.expiresAt.toISOString(),
    user_agent: session.userAgent,
    is_current: session.id === currentSessionId,
  };
}

export function registerAuthRoutes(app: FastifyInstance, service: AuthService, guards: AuthGuards) {
  app.post("/api/auth/login", {
    schema: {
      tags: ["Auth"],
      summary: "Sign in with email and password",
      body: loginBodyJsonSchema,
      response: {
        200: authResponseJsonSchema,
        400: errorJsonSchema,
        401: errorJsonSchema,
        403: errorJsonSchema,
        415: errorJsonSchema,
        429: errorJsonSchema,
      },
    },
    config: {
      rateLimit: {
        max: service.config.auth.loginRateLimitMax,
        timeWindow: service.config.auth.loginRateLimitWindowSeconds * 1000,
      },
    },
  }, async (request, reply) => {
    const unsupported = requireJsonContentType(request, reply);
    if (unsupported) return unsupported;

    assertTrustedOrigin(request, service);

    const body = loginBodySchema.safeParse(request.body);
    if (!body.success) return sendValidationError(reply, body.error.issues);

    const user = await service.authenticatePassword(body.data.email, body.data.password);
    if (!user) {
      return sendUnauthorized(reply, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }

    const session = await service.createSession(user.id, sessionMetadata(request));
    await service.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: service.clock() },
    });

    setRefreshCookie(reply, session.rawToken, session.session.expiresAt, service.config.auth, service.clock());
    const accessToken = await service.issueAccessToken(user, session.session.id);
    noStore(reply);

    return authResponse(user, accessToken, service.config.auth.accessTokenTtlSeconds);
  });

  app.post("/api/auth/refresh", {
    schema: {
      tags: ["Auth"],
      summary: "Rotate the refresh session and issue a new access token",
      security: [{ refreshCookie: [] }],
      response: {
        200: authResponseJsonSchema,
        401: errorJsonSchema,
        403: errorJsonSchema,
      },
    },
  }, async (request, reply) => {
    assertTrustedOrigin(request, service);
    noStore(reply);

    const rawToken = readRefreshCookie(request, service.config.auth);
    if (!rawToken) {
      return sendUnauthorized(reply, "REFRESH_TOKEN_MISSING", "A refresh session is required.");
    }

    const result = await service.rotateSession(rawToken, sessionMetadata(request));
    if (result.kind !== "rotated") {
      return refreshError(reply, service, result.kind);
    }

    const user = await service.loadUserById(result.session.userId);
    if (!user || !user.isActive) {
      await service.revokeSessionFamily(result.session.familyId, "user_inactive");
      clearRefreshCookie(reply, service.config.auth);
      return sendUnauthorized(reply, "SESSION_REVOKED", "The session is no longer valid.");
    }

    setRefreshCookie(
      reply,
      result.rawToken,
      result.session.expiresAt,
      service.config.auth,
      service.clock(),
    );
    const accessToken = await service.issueAccessToken(user, result.session.id);
    return authResponse(user, accessToken, service.config.auth.accessTokenTtlSeconds);
  });

  app.post("/api/auth/logout", {
    schema: {
      tags: ["Auth"],
      summary: "Revoke the current refresh session",
      security: [{ refreshCookie: [] }],
      response: {
        204: { type: "null" },
        403: errorJsonSchema,
      },
    },
  }, async (request, reply) => {
    assertTrustedOrigin(request, service);
    noStore(reply);

    const rawToken = readRefreshCookie(request, service.config.auth);
    if (rawToken) {
      await service.revokeRawToken(rawToken, "logout");
    }

    const header = request.headers.authorization;
    if (header?.startsWith("Bearer ")) {
      try {
        const payload = await service.verifyToken(header.slice("Bearer ".length).trim());
        await service.revokeSession(payload.sid, "logout");
      } catch {
        // Logout is intentionally idempotent. An expired access token does not
        // prevent the refresh cookie from being cleared.
      }
    }

    clearRefreshCookie(reply, service.config.auth);
    return reply.code(204).send();
  });

  app.post("/api/auth/logout-all", {
    schema: {
      tags: ["Auth"],
      summary: "Revoke every session for the signed-in user",
      security: [{ bearerAuth: [] }],
      response: {
        204: { type: "null" },
        401: errorJsonSchema,
      },
    },
    preHandler: [guards.authenticate],
  }, async (request, reply) => {
    const auth = request.auth!;
    await service.revokeAll(auth.user.id, "logout_all");
    clearRefreshCookie(reply, service.config.auth);
    noStore(reply);
    return reply.code(204).send();
  });

  app.get("/api/auth/me", {
    schema: {
      tags: ["Auth"],
      summary: "Get the current authenticated user",
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: "object",
          required: ["user"],
          properties: { user: userJsonSchema },
        },
        401: errorJsonSchema,
      },
    },
    preHandler: [guards.authenticate],
  }, async (request, reply) => {
    noStore(reply);
    return { user: toAuthUserJson(request.auth!.user) };
  });

  app.get("/api/auth/sessions", {
    schema: {
      tags: ["Auth"],
      summary: "List active sessions for the signed-in user",
      security: [{ bearerAuth: [] }],
      response: {
        200: {
          type: "object",
          required: ["sessions"],
          properties: {
            sessions: {
              type: "array",
              items: {
                type: "object",
                required: ["id", "created_at", "expires_at", "is_current"],
                properties: {
                  id: { type: "string" },
                  created_at: { type: "string" },
                  last_used_at: { type: ["string", "null"] },
                  expires_at: { type: "string" },
                  user_agent: { type: ["string", "null"] },
                  is_current: { type: "boolean" },
                },
              },
            },
          },
        },
        401: errorJsonSchema,
      },
    },
    preHandler: [
      guards.authenticate,
      guards.requireAnyPermission([PERMISSIONS.SESSION_MANAGE_SELF, PERMISSIONS.SESSION_MANAGE_ANY]),
    ],
  }, async (request, reply) => {
    noStore(reply);
    const auth = request.auth!;
    const sessions = await service.listSessions(auth.user.id);
    return { sessions: sessions.map((session) => sessionJson(session, auth.sessionId)) };
  });

  app.delete("/api/auth/sessions/:sessionId", {
    schema: {
      tags: ["Auth"],
      summary: "Revoke one of the signed-in user's sessions",
      security: [{ bearerAuth: [] }],
      params: {
        type: "object",
        required: ["sessionId"],
        properties: { sessionId: { type: "string", minLength: 1 } },
      },
      response: {
        204: { type: "null" },
        401: errorJsonSchema,
        403: errorJsonSchema,
        404: errorJsonSchema,
      },
    },
    preHandler: [
      guards.authenticate,
      guards.requireAnyPermission([PERMISSIONS.SESSION_MANAGE_SELF, PERMISSIONS.SESSION_MANAGE_ANY]),
    ],
  }, async (request, reply) => {
    const params = sessionParamsSchema.safeParse(request.params);
    if (!params.success) return sendValidationError(reply, params.error.issues);

    const auth = request.auth!;
    const session = await service.prisma.authSession.findUnique({
      where: { id: params.data.sessionId },
    });
    if (!session) {
      return sendError(reply, 404, "SESSION_NOT_FOUND", "The session does not exist.");
    }
    if (
      session.userId !== auth.user.id
      && !auth.user.permissions.includes(PERMISSIONS.SESSION_MANAGE_ANY)
    ) {
      return sendError(reply, 403, "FORBIDDEN", "You do not have permission to perform this action.");
    }

    await service.revokeSessionFamily(session.familyId, "revoked_by_user");
    noStore(reply);
    return reply.code(204).send();
  });
}
