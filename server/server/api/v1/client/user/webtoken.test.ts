import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./webtoken.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  aPITokenCreate: vi.fn(),
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({
  default: { verify: mocks.jwtVerify },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    client: {
      findUnique: mocks.clientFindUnique,
      updateMany: mocks.clientUpdateMany,
    },
    aPIToken: { create: mocks.aPITokenCreate },
  },
}));

vi.mock("~/server/plugins/04.auth-init", () => ({
  CLIENT_WEBTOKEN_ACLS: ["user:read"],
}));

describe("POST /api/v1/client/user/webtoken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
      args?.select
        ? Promise.resolve({ user: { id: "user-1", admin: false } })
        : Promise.resolve({ id: "client-1", name: "PC", capabilities: [] }),
    );
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("creates a client-mode API token and returns it", async () => {
    mocks.aPITokenCreate.mockResolvedValue({ token: "secret-token" });

    const result = await handler(makeClientEvent({}));

    expect(result).toBe("secret-token");
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        clientId: "client-1",
        userId: "user-1",
        mode: "Client",
        acls: ["user:read"],
      }),
    });
  });

  it("names the token after the client", async () => {
    mocks.aPITokenCreate.mockResolvedValue({ token: "t" });
    await handler(makeClientEvent({}));
    expect(mocks.aPITokenCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: expect.stringContaining("PC Web Access Token"),
      }),
    });
  });
});
