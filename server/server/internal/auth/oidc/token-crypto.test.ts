import { describe, it, expect } from "vitest";
import { encryptToken, decryptToken } from "./token-crypto";

describe("token-crypto", () => {
  describe("encryptToken/decryptToken round-trip", () => {
    it("encrypts and decrypts a simple string", () => {
      const plaintext = "my-refresh-token-12345";
      const encrypted = encryptToken(plaintext);
      const decrypted = decryptToken(encrypted);

      expect(decrypted).toBe(plaintext);
    });

    it("produces different ciphertext for same plaintext (random IV)", () => {
      const plaintext = "same-token";
      const encrypted1 = encryptToken(plaintext);
      const encrypted2 = encryptToken(plaintext);

      expect(encrypted1).not.toBe(encrypted2);
      expect(decryptToken(encrypted1)).toBe(plaintext);
      expect(decryptToken(encrypted2)).toBe(plaintext);
    });

    it("handles empty string", () => {
      const encrypted = encryptToken("");
      expect(decryptToken(encrypted)).toBe("");
    });

    it("handles long strings", () => {
      const plaintext = "x".repeat(10000);
      const encrypted = encryptToken(plaintext);
      expect(decryptToken(encrypted)).toBe(plaintext);
    });

    it("handles unicode strings", () => {
      const plaintext = "token-with-unicode-🔐-日本語";
      const encrypted = encryptToken(plaintext);
      expect(decryptToken(encrypted)).toBe(plaintext);
    });

    it("produces base64-encoded output", () => {
      const encrypted = encryptToken("test");
      expect(encrypted).toMatch(/^[A-Za-z0-9+/=]+$/);
    });
  });

  describe("decryptToken error handling", () => {
    it("returns undefined for invalid base64", () => {
      expect(decryptToken("not-valid-base64!!!")).toBeUndefined();
    });

    it("returns undefined for truncated ciphertext", () => {
      const encrypted = encryptToken("test");
      const truncated = encrypted.substring(0, 10);
      expect(decryptToken(truncated)).toBeUndefined();
    });

    it("returns undefined for tampered ciphertext", () => {
      const encrypted = encryptToken("test");
      // Flip a byte in the middle
      const data = Buffer.from(encrypted, "base64");
      data[Math.floor(data.length / 2)] ^= 0xff;
      const tampered = data.toString("base64");
      expect(decryptToken(tampered)).toBeUndefined();
    });

    it("returns undefined for empty string", () => {
      expect(decryptToken("")).toBeUndefined();
    });
  });
});
