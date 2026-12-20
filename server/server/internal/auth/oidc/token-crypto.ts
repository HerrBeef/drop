import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { systemConfig } from "../../config/sys-conf";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey(): Buffer {
  const secret = systemConfig.getSessionSecret();
  // Derive a 32-byte key from the session secret using SHA-256
  return createHash("sha256").update(secret).digest();
}

/**
 * Encrypts a token string using AES-256-GCM with the session secret.
 * Returns a base64-encoded string containing IV + authTag + ciphertext.
 */
export function encryptToken(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Combine IV + authTag + ciphertext and encode as base64
  return Buffer.concat([iv, authTag, encrypted]).toString("base64");
}

/**
 * Decrypts a token string encrypted with encryptToken.
 * Returns the original plaintext or undefined if decryption fails.
 */
export function decryptToken(ciphertext: string): string | undefined {
  try {
    const key = getEncryptionKey();
    const data = Buffer.from(ciphertext, "base64");

    if (data.length < IV_LENGTH + AUTH_TAG_LENGTH) {
      return undefined;
    }

    const iv = data.subarray(0, IV_LENGTH);
    const authTag = data.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
    const encrypted = data.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return undefined;
  }
}
