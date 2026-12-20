import { describe, it, expect } from "vitest";
import { dropEncodeArrayBase64, dropDecodeArrayBase64 } from "./totp";

describe("totp base64 helpers", () => {
  it("round-trips arbitrary bytes", () => {
    const original = new Uint8Array([0, 1, 2, 127, 128, 255]);
    const encoded = dropEncodeArrayBase64(original);
    const decoded = dropDecodeArrayBase64(encoded);
    expect(decoded).toEqual(original);
  });

  it("round-trips a typical 20-byte TOTP secret", () => {
    const secret = new Uint8Array(20);
    for (let i = 0; i < secret.length; i++) secret[i] = i * 7 + 3;
    const decoded = dropDecodeArrayBase64(dropEncodeArrayBase64(secret));
    expect(decoded).toEqual(secret);
  });

  it("encodes to valid base64", () => {
    const encoded = dropEncodeArrayBase64(
      new Uint8Array([72, 101, 108, 108, 111]),
    );
    // "Hello" in base64
    expect(encoded).toBe("SGVsbG8=");
  });

  it("handles empty input", () => {
    const encoded = dropEncodeArrayBase64(new Uint8Array([]));
    expect(encoded).toBe("");
    expect(dropDecodeArrayBase64(encoded)).toEqual(new Uint8Array([]));
  });

  it("decodes known base64 to expected bytes", () => {
    // "SGVsbG8=" is "Hello"
    expect(dropDecodeArrayBase64("SGVsbG8=")).toEqual(
      new Uint8Array([72, 101, 108, 108, 111]),
    );
  });
});
