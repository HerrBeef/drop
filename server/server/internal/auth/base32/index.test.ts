import { describe, it, expect } from "vitest";
import { b32e, b32d } from "./index.js";

describe("base32 encoding (b32e)", () => {
  it("encodes empty array to empty string", () => {
    expect(b32e(new Uint8Array([]))).toBe("");
  });

  it("encodes single byte with padding", () => {
    // 0x00 -> "AA======"
    expect(b32e(new Uint8Array([0]))).toBe("AA======");
  });

  it("encodes 'f' (0x66) correctly per RFC 4648", () => {
    // "f" -> "MY======"
    expect(b32e(new Uint8Array([0x66]))).toBe("MY======");
  });

  it("encodes 'fo' (0x66 0x6f) correctly per RFC 4648", () => {
    // "fo" -> "MZXQ===="
    expect(b32e(new Uint8Array([0x66, 0x6f]))).toBe("MZXQ====");
  });

  it("encodes 'foo' (0x66 0x6f 0x6f) correctly per RFC 4648", () => {
    // "foo" -> "MZXW6==="
    expect(b32e(new Uint8Array([0x66, 0x6f, 0x6f]))).toBe("MZXW6===");
  });

  it("encodes 'foob' (0x66 0x6f 0x6f 0x62) correctly per RFC 4648", () => {
    // "foob" -> "MZXW6YQ="
    expect(b32e(new Uint8Array([0x66, 0x6f, 0x6f, 0x62]))).toBe("MZXW6YQ=");
  });

  it("encodes 'fooba' (0x66 0x6f 0x6f 0x62 0x61) correctly per RFC 4648", () => {
    // "fooba" -> "MZXW6YTB"
    expect(b32e(new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61]))).toBe(
      "MZXW6YTB",
    );
  });

  it("encodes 'foobar' (6 bytes) correctly per RFC 4648", () => {
    // "foobar" -> "MZXW6YTBOI======"
    expect(b32e(new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72]))).toBe(
      "MZXW6YTBOI======",
    );
  });

  it("encodes 5-byte boundary without padding", () => {
    const input = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]); // "Hello"
    const result = b32e(input);
    expect(result).toBe("JBSWY3DP");
    expect(result.length).toBe(8);
  });

  it("encodes 10 bytes (two complete blocks)", () => {
    const input = new Uint8Array([
      0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x57, 0x6f, 0x72, 0x6c, 0x64,
    ]); // "HelloWorld"
    const result = b32e(input);
    expect(result).toBe("JBSWY3DPK5XXE3DE");
    expect(result.length).toBe(16);
  });
});

describe("base32 decoding (b32d)", () => {
  it("decodes empty string to empty array", () => {
    expect(b32d("")).toEqual(new Uint8Array([]));
  });

  it("decodes 'MY======' to 'f' per RFC 4648", () => {
    expect(b32d("MY======")).toEqual(new Uint8Array([0x66]));
  });

  it("decodes 'MZXQ====' to 'fo' per RFC 4648", () => {
    expect(b32d("MZXQ====")).toEqual(new Uint8Array([0x66, 0x6f]));
  });

  it("decodes 'MZXW6===' to 'foo' per RFC 4648", () => {
    expect(b32d("MZXW6===")).toEqual(new Uint8Array([0x66, 0x6f, 0x6f]));
  });

  it("decodes 'MZXW6YQ=' to 'foob' per RFC 4648", () => {
    expect(b32d("MZXW6YQ=")).toEqual(new Uint8Array([0x66, 0x6f, 0x6f, 0x62]));
  });

  it("decodes 'MZXW6YTB' to 'fooba' per RFC 4648", () => {
    expect(b32d("MZXW6YTB")).toEqual(
      new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61]),
    );
  });

  it("decodes 'MZXW6YTBOI======' to 'foobar' per RFC 4648", () => {
    expect(b32d("MZXW6YTBOI======")).toEqual(
      new Uint8Array([0x66, 0x6f, 0x6f, 0x62, 0x61, 0x72]),
    );
  });
});

describe("base32 round-trip", () => {
  it("round-trips various lengths correctly", () => {
    const testCases = [
      new Uint8Array([0x00]),
      new Uint8Array([0xff]),
      new Uint8Array([0x00, 0x00]),
      new Uint8Array([0xff, 0xff]),
      new Uint8Array([0x00, 0x00, 0x00]),
      new Uint8Array([0xff, 0xff, 0xff]),
      new Uint8Array([0x00, 0x00, 0x00, 0x00]),
      new Uint8Array([0xff, 0xff, 0xff, 0xff]),
      new Uint8Array([0x00, 0x00, 0x00, 0x00, 0x00]),
      new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff]),
      new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]), // "Hello"
      new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0xca, 0xfe]), // 6 bytes
      new Uint8Array(Array.from({ length: 20 }, (_, i) => i)), // 20 bytes (TOTP secret length)
    ];

    for (const input of testCases) {
      const encoded = b32e(input);
      const decoded = b32d(encoded);
      expect(decoded).toEqual(input);
    }
  });

  it("round-trips a typical TOTP secret (20 bytes)", () => {
    // Typical TOTP secret is 20 bytes (160 bits)
    const secret = new Uint8Array([
      0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef, 0x00, 0x01,
      0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09,
    ]);
    const encoded = b32e(secret);
    expect(encoded).toMatch(/^[A-Z2-7]+=*$/);
    expect(b32d(encoded)).toEqual(secret);
  });
});
