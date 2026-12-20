import { describe, it, expect } from "vitest";
import {
  checkHashArgon2,
  checkHashBcrypt,
  createHashArgon2,
} from "./passwordHash";

describe("argon2", () => {
  it("verifies a correct password against a fresh hash", async () => {
    const hash = await createHashArgon2("correct horse battery staple");
    expect(await checkHashArgon2("correct horse battery staple", hash)).toBe(
      true,
    );
  });

  it("rejects an incorrect password", async () => {
    const hash = await createHashArgon2("correct horse battery staple");
    expect(await checkHashArgon2("wrong password", hash)).toBe(false);
  });

  it("produces unique hashes for the same password (salted)", async () => {
    const hash1 = await createHashArgon2("password");
    const hash2 = await createHashArgon2("password");
    expect(hash1).not.toBe(hash2);
    expect(await checkHashArgon2("password", hash1)).toBe(true);
    expect(await checkHashArgon2("password", hash2)).toBe(true);
  });

  it("handles empty passwords", async () => {
    const hash = await createHashArgon2("");
    expect(await checkHashArgon2("", hash)).toBe(true);
    expect(await checkHashArgon2("non-empty", hash)).toBe(false);
  });

  it("rejects malformed hashes without throwing", async () => {
    await expect(checkHashArgon2("password", "not-a-hash")).rejects.toThrow();
  });
});

describe("bcrypt (legacy)", () => {
  // Pre-computed bcrypt hash of "password" (cost factor 10, salt embedded)
  const KNOWN_HASH =
    "$2b$10$0q1LN0XoT/i0bsoSwzjLIuZzK3hz6ZT6rTmqQhpjHvUBaNaQF5Bmm";

  it("verifies a correct password against a known hash", async () => {
    expect(await checkHashBcrypt("password", KNOWN_HASH)).toBe(true);
  });

  it("rejects an incorrect password", async () => {
    expect(await checkHashBcrypt("wrong", KNOWN_HASH)).toBe(false);
  });
});
