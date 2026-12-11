import { describe, expect, it } from "vitest";
import {
  DEFAULT_PASSWORD_OPTIONS,
  hashPassword,
  needsRehash,
  verifyPassword,
} from "../src/auth/password.js";

const fastOptions = { N: 1024, r: 8, p: 1 };

describe("password hashing", () => {
  it("verifies the correct password and rejects a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple", fastOptions);

    await expect(verifyPassword("correct horse battery staple", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong password", hash)).resolves.toBe(false);
  });

  it("uses a fresh salt for every hash", async () => {
    const first = await hashPassword("same password", fastOptions);
    const second = await hashPassword("same password", fastOptions);

    expect(first).not.toBe(second);
  });

  it("rejects malformed hashes safely", async () => {
    await expect(verifyPassword("password", "not-a-hash")).resolves.toBe(false);
    await expect(verifyPassword("password", "scrypt$N=bad,r=8,p=1$salt$hash")).resolves.toBe(false);
  });

  it("detects hashes that need a parameter upgrade", async () => {
    const hash = await hashPassword("password", fastOptions);

    expect(needsRehash(hash, fastOptions)).toBe(false);
    expect(needsRehash(hash, DEFAULT_PASSWORD_OPTIONS)).toBe(true);
  });

  it("does not contain the plaintext password", async () => {
    const hash = await hashPassword("do-not-store-this", fastOptions);
    expect(hash).not.toContain("do-not-store-this");
  });
});
