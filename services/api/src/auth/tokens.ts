import { randomUUID } from "node:crypto";
import { SignJWT, jwtVerify, errors as joseErrors } from "jose";

export type AccessTokenConfig = {
  secret: string;
  issuer: string;
  audience: string;
  ttlSeconds: number;
};

export type AccessTokenPayload = {
  sub: string;
  sid: string;
  role: string;
};

export class AccessTokenExpiredError extends Error {
  constructor() {
    super("The access token has expired.");
    this.name = "AccessTokenExpiredError";
  }
}

export class AccessTokenInvalidError extends Error {
  constructor() {
    super("The access token is not valid.");
    this.name = "AccessTokenInvalidError";
  }
}

function signingKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signAccessToken(
  payload: AccessTokenPayload,
  config: AccessTokenConfig,
  now: Date = new Date(),
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return new SignJWT({
    sid: payload.sid,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuer(config.issuer)
    .setAudience(config.audience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + config.ttlSeconds)
    .setJti(randomUUID())
    .sign(signingKey(config.secret));
}

export async function verifyAccessToken(
  token: string,
  config: AccessTokenConfig,
): Promise<AccessTokenPayload> {
  try {
    const { payload } = await jwtVerify(token, signingKey(config.secret), {
      issuer: config.issuer,
      audience: config.audience,
      algorithms: ["HS256"],
      clockTolerance: 30,
    });

    if (typeof payload.sub !== "string" || typeof payload.sid !== "string" || typeof payload.role !== "string") {
      throw new AccessTokenInvalidError();
    }

    return {
      sub: payload.sub,
      sid: payload.sid,
      role: payload.role,
    };
  } catch (error) {
    if (error instanceof AccessTokenInvalidError) throw error;
    if (error instanceof joseErrors.JWTExpired) throw new AccessTokenExpiredError();
    throw new AccessTokenInvalidError();
  }
}
