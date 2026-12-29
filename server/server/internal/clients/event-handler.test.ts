import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeClientEvent, makeEvent } from "~/tests/helpers";
import { defineClientEventHandler } from "./event-handler";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  verify: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({ default: { verify: mocks.verify } }));

vi.mock("../db/database", () => ({
  default: {
    client: {
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
    },
  },
}));

describe("defineClientEventHandler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.verify.mockReturnValue({ sub: "client-1" });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.findUnique.mockResolvedValue({
      id: "client-1",
      user: { id: "user-1" },
    });
  });

  it("rejects missing and unsupported authorization", async () => {
    const handler = defineClientEventHandler(() => "ok");

    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(
      handler(makeEvent({ headers: { authorization: "Basic token" } })),
    ).rejects.toMatchObject({ statusCode: 403, message: "No authentication" });
  });

  it("rejects incomplete JWT authorization", async () => {
    const handler = defineClientEventHandler(() => "ok");

    await expect(
      handler(makeEvent({ headers: { authorization: "JWT client-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects unknown clients and invalid signatures", async () => {
    const handler = defineClientEventHandler(() => "ok");
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
      message: "Invalid client ID",
    });

    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.verify.mockImplementation(() => {
      throw new Error("bad signature");
    });
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
      message: "Invalid nonce signature.",
    });
  });

  it("verifies JWTs with the client certificate and restricted options", async () => {
    const handler = defineClientEventHandler(() => "ok");

    await handler(makeClientEvent({ clientId: "client-9", token: "token-9" }));

    expect(mocks.fetchClientCertificate).toHaveBeenCalledWith("client-9");
    expect(mocks.verify).toHaveBeenCalledWith("token-9", "cert-pem", {
      clockTolerance: 30_000,
      algorithms: ["ES384"],
    });
  });

  it("provides client and user fetch utilities", async () => {
    const client = { id: "client-1" };
    const user = { id: "user-1" };
    mocks.findUnique
      .mockResolvedValueOnce(client)
      .mockResolvedValueOnce({ user });
    const handler = defineClientEventHandler(async (_event, utils) => ({
      clientId: utils.clientId,
      client: await utils.fetchClient(),
      user: await utils.fetchUser(),
    }));

    await expect(handler(makeClientEvent({}))).resolves.toEqual({
      clientId: "client-1",
      client,
      user,
    });
  });

  it("updates lastConnected before invoking the handler", async () => {
    const invocation = vi.fn();
    const handler = defineClientEventHandler(invocation);

    await handler(makeClientEvent({ clientId: "client-9" }));

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "client-9" },
      data: { lastConnected: expect.any(Date) },
    });
    expect(invocation).toHaveBeenCalledTimes(1);
    expect(mocks.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      invocation.mock.invocationCallOrder[0],
    );
  });
});
