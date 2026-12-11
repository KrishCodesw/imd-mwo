import { randomUUID } from "node:crypto";
import type { AuthSession, Prisma, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../config.js";
import {
  hashPassword,
  needsRehash,
  verifyPassword,
  type PasswordOptions,
} from "./password.js";
import {
  createSession as createSessionRecord,
  listActiveSessions,
  revokeAllForUser,
  revokeByRawToken,
  revokeBySessionId,
  revokeFamily,
  rotateSession as rotateSessionRecord,
  type RotationResult,
  type SessionCreation,
  type SessionMetadata,
} from "./sessions.js";
import {
  signAccessToken,
  verifyAccessToken,
  type AccessTokenPayload,
} from "./tokens.js";
import { authUserInclude, type UserWithRole } from "./types.js";

export type SessionWithUser = Prisma.AuthSessionGetPayload<{
  include: {
    user: {
      include: {
        role: {
          include: {
            permissions: {
              include: {
                permission: true;
              };
            };
          };
        };
      };
    };
  };
}>;

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService(
  prisma: PrismaClient,
  config: AppConfig,
  clock: () => Date = () => new Date(),
) {
  const passwordOptions: PasswordOptions = {
    N: config.auth.scryptN,
    r: config.auth.scryptR,
    p: config.auth.scryptP,
    keyLength: 64,
  };
  const tokenConfig = {
    secret: config.auth.accessTokenSecret,
    issuer: config.auth.issuer,
    audience: config.auth.audience,
    ttlSeconds: config.auth.accessTokenTtlSeconds,
  };
  let dummyHash: Promise<string> | undefined;

  function getDummyHash(): Promise<string> {
    dummyHash ??= hashPassword(randomUUID(), passwordOptions);
    return dummyHash;
  }

  function normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async function findUserByEmail(email: string): Promise<UserWithRole | null> {
    return prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
      include: authUserInclude,
    });
  }

  async function loadUserById(userId: string): Promise<UserWithRole | null> {
    return prisma.user.findUnique({
      where: { id: userId },
      include: authUserInclude,
    });
  }

  async function findSessionForAuth(sessionId: string): Promise<SessionWithUser | null> {
    return prisma.authSession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: authUserInclude,
        },
      },
    });
  }

  async function authenticatePassword(email: string, password: string): Promise<UserWithRole | null> {
    const user = await findUserByEmail(email);
    if (!user || !user.passwordHash || !user.isActive) {
      await verifyPassword(password, await getDummyHash());
      return null;
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) return null;

    if (needsRehash(user.passwordHash, passwordOptions)) {
      const passwordHash = await hashPassword(password, passwordOptions);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      return { ...user, passwordHash };
    }

    return user;
  }

  async function issueAccessToken(user: UserWithRole, sessionId: string): Promise<string> {
    return signAccessToken(
      { sub: user.id, sid: sessionId, role: user.role.key },
      tokenConfig,
      clock(),
    );
  }

  async function createSession(
    userId: string,
    metadata: SessionMetadata,
  ): Promise<SessionCreation> {
    return createSessionRecord(
      prisma,
      userId,
      config.auth.refreshTokenTtlDays,
      metadata,
      clock(),
    );
  }

  async function rotateSession(rawToken: string, metadata: SessionMetadata): Promise<RotationResult> {
    return rotateSessionRecord(prisma, rawToken, metadata, clock());
  }

  async function revokeRawToken(rawToken: string, reason: string): Promise<AuthSession | null> {
    return revokeByRawToken(prisma, rawToken, reason, clock());
  }

  async function revokeSession(sessionId: string, reason: string): Promise<AuthSession | null> {
    return revokeBySessionId(prisma, sessionId, reason, clock());
  }

  async function revokeAll(userId: string, reason: string): Promise<number> {
    return revokeAllForUser(prisma, userId, reason, clock());
  }

  async function revokeSessionFamily(familyId: string, reason: string): Promise<number> {
    return revokeFamily(prisma, familyId, reason, clock());
  }

  async function listSessions(userId: string): Promise<AuthSession[]> {
    return listActiveSessions(prisma, userId, clock());
  }

  async function verifyToken(token: string): Promise<AccessTokenPayload> {
    return verifyAccessToken(token, tokenConfig);
  }

  return {
    prisma,
    config,
    clock,
    normalizeEmail,
    authenticatePassword,
    findUserByEmail,
    loadUserById,
    findSessionForAuth,
    issueAccessToken,
    verifyToken,
    createSession,
    rotateSession,
    revokeRawToken,
    revokeSession,
    revokeAll,
    revokeSessionFamily,
    listSessions,
    getDummyHash,
  };
}
