import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  playtimeFindMany: vi.fn(),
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
    playtime: { findMany: mocks.playtimeFindMany },
  },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({ user: { id: "user-1", admin: false } })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("GET /api/v1/client/playtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["TrackPlaytime"]);
  });

  it("rejects with 403 when the client lacks the TrackPlaytime capability", async () => {
    mockClient([]);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's playtimes", async () => {
    const playtimes = [{ gameId: "g1", userId: "user-1", seconds: 120 }];
    mocks.playtimeFindMany.mockResolvedValue(playtimes);

    const result = await handler(makeClientEvent({}));

    expect(result).toEqual(playtimes);
    expect(mocks.playtimeFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
  });
});
