import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./handshake.post";

const mocks = vi.hoisted(() => ({
  fetchClient: vi.fn(),
  finialiseClient: vi.fn(),
  generateClientCertificate: vi.fn(),
  storeClientCertificate: vi.fn(),
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: {
    fetchClient: mocks.fetchClient,
    finialiseClient: mocks.finialiseClient,
  },
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    generateClientCertificate: mocks.generateClientCertificate,
    storeClientCertificate: mocks.storeClientCertificate,
  }),
}));

describe("POST /api/v1/client/auth/handshake", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects with 400 when the client id or token is missing", async () => {
    await expect(handler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 403 for an unknown client id", async () => {
    mocks.fetchClient.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ body: { clientId: "nope", token: "t" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 for a client without an auth token", async () => {
    mocks.fetchClient.mockResolvedValue({
      authToken: null,
      userId: "user-1",
      data: { name: "PC" },
    });
    await expect(
      handler(makeEvent({ body: { clientId: "c1", token: "t" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 403 for a mismatched token", async () => {
    mocks.fetchClient.mockResolvedValue({
      authToken: "real-token",
      userId: "user-1",
      data: { name: "PC" },
    });
    await expect(
      handler(makeEvent({ body: { clientId: "c1", token: "wrong" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("issues and stores a client certificate", async () => {
    mocks.fetchClient.mockResolvedValue({
      authToken: "token-1",
      userId: "user-1",
      data: { name: "PC" },
    });
    const bundle = { priv: "private-key", cert: "cert-pem" };
    mocks.generateClientCertificate.mockResolvedValue(bundle);
    mocks.finialiseClient.mockResolvedValue({ id: "c1" });
    mocks.storeClientCertificate.mockResolvedValue(undefined);

    const result = await handler(
      makeEvent({ body: { clientId: "c1", token: "token-1" } }),
    );

    expect(result).toEqual({
      private: "private-key",
      certificate: "cert-pem",
      id: "c1",
    });
    expect(mocks.generateClientCertificate).toHaveBeenCalledWith("c1", "PC");
    expect(mocks.storeClientCertificate).toHaveBeenCalledWith("c1", bundle);
    expect(mocks.finialiseClient).toHaveBeenCalledWith("c1");
  });
});
