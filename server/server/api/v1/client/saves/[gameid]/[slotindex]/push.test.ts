import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./push.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  gameFindUnique: vi.fn(),
  pushSave: vi.fn(),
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
    game: { findUnique: mocks.gameFindUnique },
  },
}));

vi.mock("~/server/internal/saves", () => ({
  default: { pushSave: mocks.pushSave },
}));

describe("POST /api/v1/client/saves/[gameid]/[slotindex]/push", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
      args?.select
        ? Promise.resolve({ user: { id: "user-1", admin: false } })
        : Promise.resolve({
            id: "client-1",
            name: "PC",
            capabilities: ["CloudSaves"],
          }),
    );
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.pushSave.mockResolvedValue(undefined);
  });

  it("rejects with 403 when the capability is missing", async () => {
    mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
      args?.select
        ? Promise.resolve({ user: { id: "user-1" } })
        : Promise.resolve({ id: "client-1", capabilities: [] }),
    );
    await expect(
      handler(makeClientEvent({ params: { gameid: "g1", slotindex: "0" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the slotindex is not a number", async () => {
    await expect(
      handler(makeClientEvent({ params: { gameid: "g1", slotindex: "abc" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an invalid game ID", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { gameid: "nope", slotindex: "0" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("pushes the save via the save manager", async () => {
    const event = makeClientEvent({
      params: { gameid: "g1", slotindex: "2" },
    });
    await handler(event);

    expect(mocks.pushSave).toHaveBeenCalledWith(
      "g1",
      "user-1",
      2,
      event.node.req,
      "client-1",
    );
  });
});
