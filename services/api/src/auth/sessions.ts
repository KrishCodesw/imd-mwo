import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { AuthSession, PrismaClient } from "@prisma/client";

export type SessionMetadata = {
  userAgent?: string | undefined;
  ipAddress?: string | undefined;
};

export type SessionCreation = {
  rawToken: string;
  session: AuthSession;
};

export type RotationResult =
  | {
    kind: "rotated";
    rawToken: string;
    session: AuthSession;
    previousSession: AuthSession;
  }
  | {
    kind: "invalid" | "expired" | "reused" | "revoked";
  };

export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sessionExpiry(now: Date, ttlDays: number): Date {
  return new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
}

function metadataData(metadata: SessionMetadata) {
  return {
    userAgent: metadata.userAgent ? metadata.userAgent.slice(0, 255) : null,
    ipAddress: metadata.ipAddress ?? null,
  };
}

export async function createSession(
  prisma: PrismaClient,
  userId: string,
  ttlDays: number,
  metadata: SessionMetadata = {},
  now: Date = new Date(),
): Promise<SessionCreation> {
  const rawToken = generateRefreshToken();
  const session = await prisma.authSession.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(rawToken),
      familyId: randomUUID(),
      expiresAt: sessionExpiry(now, ttlDays),
      lastUsedAt: now,
      ...metadataData(metadata),
    },
  });

  return { rawToken, session };
}

/**
 * Rotates a refresh token. The transaction returns a result instead of throwing
 * so that reuse/expiry revocations are committed rather than rolled back.
 */
export async function rotateSession(
  prisma: PrismaClient,
  rawToken: string,
  metadata: SessionMetadata = {},
  now: Date = new Date(),
): Promise<RotationResult> {
  if (!rawToken) return { kind: "invalid" };
  const tokenHash = hashRefreshToken(rawToken);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.authSession.findUnique({ where: { tokenHash } });
    if (!existing) return { kind: "invalid" as const };

    if (existing.revokedAt) {
      await tx.authSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "reuse_detected" },
      });
      return { kind: existing.revokedReason === "rotated" ? "reused" as const : "revoked" as const };
    }

    if (existing.expiresAt.getTime() <= now.getTime()) {
      await tx.authSession.update({
        where: { id: existing.id },
        data: { revokedAt: now, revokedReason: "expired" },
      });
      return { kind: "expired" as const };
    }

    const user = await tx.user.findUnique({ where: { id: existing.userId }, select: { isActive: true } });
    if (!user || !user.isActive) {
      await tx.authSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "user_inactive" },
      });
      return { kind: "revoked" as const };
    }

    const rawReplacement = generateRefreshToken();
    const replacement = await tx.authSession.create({
      data: {
        userId: existing.userId,
        tokenHash: hashRefreshToken(rawReplacement),
        familyId: existing.familyId,
        expiresAt: existing.expiresAt,
        lastUsedAt: now,
        ...metadataData(metadata),
      },
    });

    const updated = await tx.authSession.updateMany({
      where: { id: existing.id, revokedAt: null },
      data: {
        revokedAt: now,
        revokedReason: "rotated",
        lastUsedAt: now,
        replacedBySessionId: replacement.id,
      },
    });

    if (updated.count !== 1) {
      await tx.authSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: now, revokedReason: "reuse_detected" },
      });
      return { kind: "reused" as const };
    }

    return {
      kind: "rotated" as const,
      rawToken: rawReplacement,
      session: replacement,
      previousSession: existing,
    };
  });

  return result;
}

export async function revokeFamily(
  prisma: PrismaClient,
  familyId: string,
  reason: string,
  now: Date = new Date(),
): Promise<number> {
  const result = await prisma.authSession.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return result.count;
}

export async function revokeByRawToken(
  prisma: PrismaClient,
  rawToken: string,
  reason: string,
  now: Date = new Date(),
): Promise<AuthSession | null> {
  if (!rawToken) return null;
  const session = await prisma.authSession.findUnique({
    where: { tokenHash: hashRefreshToken(rawToken) },
  });
  if (!session) return null;
  await revokeFamily(prisma, session.familyId, reason, now);
  return session;
}

export async function revokeBySessionId(
  prisma: PrismaClient,
  sessionId: string,
  reason: string,
  now: Date = new Date(),
): Promise<AuthSession | null> {
  const session = await prisma.authSession.findUnique({ where: { id: sessionId } });
  if (!session) return null;
  await revokeFamily(prisma, session.familyId, reason, now);
  return session;
}

export async function revokeAllForUser(
  prisma: PrismaClient,
  userId: string,
  reason: string,
  now: Date = new Date(),
): Promise<number> {
  const result = await prisma.authSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return result.count;
}

export async function listActiveSessions(
  prisma: PrismaClient,
  userId: string,
  now: Date = new Date(),
): Promise<AuthSession[]> {
  return prisma.authSession.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
  });
}
