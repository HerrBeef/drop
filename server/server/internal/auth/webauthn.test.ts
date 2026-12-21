import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { encode } from "cbor2";
import { createHash } from "node:crypto";
import { getRpId, parseAndValidatePasskeyCreation } from "./webauthn";
import { dropEncodeArrayBase64 } from "./totp";

const mocks = vi.hoisted(() => ({
  getExternalUrl: vi.fn(),
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getExternalUrl: mocks.getExternalUrl },
}));

const RP_ID = "drop.example";
const CHALLENGE = "test-challenge-123";

function buildClientData(challenge: string = CHALLENGE) {
  const clientData = {
    type: "webauthn.create",
    challenge: dropEncodeArrayBase64(new TextEncoder().encode(challenge)),
    origin: "https://drop.example",
  };
  return dropEncodeArrayBase64(
    new TextEncoder().encode(JSON.stringify(clientData)),
  );
}

function buildAttestation(options: {
  rpId?: string;
  credentialId?: Uint8Array;
  publicKey?: unknown;
  truncateAttestedData?: boolean;
  credentialIdLength?: number;
}) {
  const {
    rpId = RP_ID,
    credentialId = new Uint8Array([10, 20, 30]),
    publicKey,
    truncateAttestedData = false,
    credentialIdLength,
  } = options;

  const coseKey =
    publicKey ??
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(32).fill(1)],
      [-3, new Uint8Array(32).fill(2)],
    ]);

  const rpIdHash = createHash("sha256").update(rpId).digest();
  const credIdLength = credentialIdLength ?? credentialId.length;
  let attestedData = Buffer.concat([
    Buffer.alloc(16),
    Buffer.from([(credIdLength >> 8) & 0xff, credIdLength & 0xff]),
    Buffer.from(credentialId),
    Buffer.from(encode(coseKey)),
  ]);
  if (truncateAttestedData) attestedData = attestedData.subarray(0, 10);

  const authData = Buffer.concat([
    rpIdHash,
    Buffer.from([0x45]),
    Buffer.from([0, 0, 0, 1]),
    attestedData,
  ]);

  return dropEncodeArrayBase64(
    new Uint8Array(encode({ fmt: "none", authData: new Uint8Array(authData) })),
  );
}

describe("getRpId", () => {
  const originalEnv = process.env.WEBAUTHN_DOMAIN;

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.WEBAUTHN_DOMAIN;
    else process.env.WEBAUTHN_DOMAIN = originalEnv;
  });

  it("uses the WEBAUTHN_DOMAIN environment variable when set", async () => {
    process.env.WEBAUTHN_DOMAIN = "https://env.example.com";
    await expect(getRpId()).resolves.toBe("env.example.com");
  });

  it("falls back to the external URL from system config", async () => {
    delete process.env.WEBAUTHN_DOMAIN;
    mocks.getExternalUrl.mockResolvedValue("https://config.example.com");
    await expect(getRpId()).resolves.toBe("config.example.com");
  });

  it("strips ports from the hostname", async () => {
    delete process.env.WEBAUTHN_DOMAIN;
    mocks.getExternalUrl.mockResolvedValue("https://drop.example:8443");
    await expect(getRpId()).resolves.toBe("drop.example");
  });
});

describe("parseAndValidatePasskeyCreation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.WEBAUTHN_DOMAIN = `https://${RP_ID}`;
  });

  afterEach(() => {
    delete process.env.WEBAUTHN_DOMAIN;
  });

  it("returns the credential id and JWK for a valid attestation", async () => {
    const result = await parseAndValidatePasskeyCreation(
      buildClientData(),
      buildAttestation({}),
      CHALLENGE,
    );

    expect(result.credentialIdStr).toBe("0a141e");
    expect(result.jwk).toMatchObject({
      kty: "EC",
      alg: "ES256",
      crv: "P-256",
    });
  });

  it("rejects with 400 when the client data is invalid", async () => {
    const badClientData = dropEncodeArrayBase64(
      new TextEncoder().encode(JSON.stringify({ type: "wrong" })),
    );

    await expect(
      parseAndValidatePasskeyCreation(
        badClientData,
        buildAttestation({}),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the challenge does not match", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData("another-challenge"),
        buildAttestation({}),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Challenge does not match.",
    });
  });

  it("rejects with 400 when the relying party ID hash differs", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData(),
        buildAttestation({ rpId: "evil.example" }),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Incorrect relying party ID",
    });
  });

  it("rejects with 400 when the attested credential data is too short", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData(),
        buildAttestation({ truncateAttestedData: true }),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message:
        "Attested credential data is missing AAGUID and/or credentialIdLength",
    });
  });

  it("rejects with 400 when the credential id is longer than the data", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData(),
        buildAttestation({ credentialIdLength: 65535 }),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Missing credential data of length: 65535",
    });
  });

  it("rejects with 400 when the public key is not a CBOR map", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData(),
        buildAttestation({ publicKey: [1, 2, 3] }),
        CHALLENGE,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: "Could not decode public key from attestion credential data",
    });
  });

  it("rejects when the attestation object is not valid CBOR", async () => {
    await expect(
      parseAndValidatePasskeyCreation(
        buildClientData(),
        dropEncodeArrayBase64(new Uint8Array([0xff, 0xff, 0xff])),
        CHALLENGE,
      ),
    ).rejects.toThrow();
  });
});
