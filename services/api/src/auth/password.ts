import { randomBytes, scrypt as scryptCallback, timingSafeEqual, type ScryptOptions } from "node:crypto";

export type PasswordOptions = {
  N: number;
  r: number;
  p: number;
  keyLength?: number;
};

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  N: 32_768,
  r: 8,
  p: 1,
  keyLength: 64,
};

const HASH_PATTERN = /^scrypt\$N=(\d+),r=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/;

function deriveKey(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

function scryptOptions(options: PasswordOptions): ScryptOptions {
  return {
    N: options.N,
    r: options.r,
    p: options.p,
    maxmem: Math.max(64 * 1024 * 1024, 128 * options.N * options.r * 2),
  };
}

export async function hashPassword(
  password: string,
  options: PasswordOptions = DEFAULT_PASSWORD_OPTIONS,
): Promise<string> {
  const keyLength = options.keyLength ?? 64;
  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt, keyLength, scryptOptions(options));
  return [
    `scrypt$N=${options.N},r=${options.r},p=${options.p}`,
    salt.toString("base64url"),
    hash.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const match = HASH_PATTERN.exec(storedHash);
  if (!match) return false;

  const n = Number(match[1]);
  const r = Number(match[2]);
  const p = Number(match[3]);
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(r) || !Number.isSafeInteger(p)) return false;

  try {
    const salt = Buffer.from(match[4] ?? "", "base64url");
    const expected = Buffer.from(match[5] ?? "", "base64url");
    if (salt.length === 0 || expected.length === 0) return false;

    const actual = await deriveKey(password, salt, expected.length, scryptOptions({
      N: n,
      r,
      p,
      keyLength: expected.length,
    }));
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    // A malformed or unreadable hash must behave like a failed password check.
    return false;
  }
}

export function needsRehash(
  storedHash: string,
  options: PasswordOptions = DEFAULT_PASSWORD_OPTIONS,
): boolean {
  const match = HASH_PATTERN.exec(storedHash);
  if (!match) return true;
  return Number(match[1]) !== options.N
    || Number(match[2]) !== options.r
    || Number(match[3]) !== options.p;
}
