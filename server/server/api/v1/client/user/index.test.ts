import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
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
  },
}));

describe("client auth pipeline (defineClientEventHandler)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", username: "alice" },
    });
  });

  it("rejects requests without an Authorization header with 403", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects non-JWT auth methods with 403", async () => {
    await expect(
      handler(makeEvent({ headers: { authorization: "Basic dXNlcjpwYXNz" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects JWT headers missing the token with 403", async () => {
    await expect(
      handler(makeEvent({ headers: { authorization: "JWT client-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects unknown client IDs with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects invalid token signatures with 403", async () => {
    mocks.jwtVerify.mockImplementation(() => {
      throw new Error("invalid signature");
    });
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("verifies the token against the client certificate with restricted algorithms", async () => {
    mocks.clientFindUnique.mockResolvedValue({ user: { id: "user-1" } });
    await handler(makeClientEvent({ clientId: "client-9", token: "tok" }));
    expect(mocks.fetchClientCertificate).toHaveBeenCalledWith("client-9");
    expect(mocks.jwtVerify).toHaveBeenCalledWith(
      "tok",
      "cert-pem",
      expect.objectContaining({
        clockTolerance: 30_000,
        algorithms: ["ES384"],
      }),
    );
  });

  it("updates the client lastConnected timestamp", async () => {
    mocks.clientFindUnique.mockResolvedValue({ user: { id: "user-1" } });
    await handler(makeClientEvent({ clientId: "client-9" }));
    expect(mocks.clientUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "client-9" } }),
    );
  });
});

describe("GET /api/v1/client/user", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("returns the user attached to the client", async () => {
    const user = { id: "user-1", username: "alice", admin: false };
    mocks.clientFindUnique.mockResolvedValue({ user });

    const result = await handler(makeClientEvent({}));

    expect(result).toEqual(user);
    expect(mocks.clientFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "client-1" },
        select: { user: true },
      }),
    );
  });
});
