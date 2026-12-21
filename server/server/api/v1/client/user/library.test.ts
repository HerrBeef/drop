import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./library.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  fetchLibrary: vi.fn(),
  getGameVisibilityFilter: vi.fn(),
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

vi.mock("~/server/internal/userlibrary", () => ({
  default: { fetchLibrary: mocks.fetchLibrary },
}));

vi.mock("~/server/internal/utils/ageRestrictions", () => ({
  getGameVisibilityFilter: mocks.getGameVisibilityFilter,
}));

describe("GET /api/v1/client/user/library", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
    mocks.getGameVisibilityFilter.mockResolvedValue({ hidden: true });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the games from the user library", async () => {
    const games = [{ id: "g1" }, { id: "g2" }];
    mocks.fetchLibrary.mockResolvedValue({
      entries: games.map((game) => ({ game })),
    });

    const result = await handler(makeClientEvent({}));

    expect(result).toEqual(games);
    expect(mocks.getGameVisibilityFilter).toHaveBeenCalledWith("user-1", false);
    expect(mocks.fetchLibrary).toHaveBeenCalledWith("user-1", {
      hidden: true,
    });
  });

  it("returns an empty array when the library is empty", async () => {
    mocks.fetchLibrary.mockResolvedValue({ entries: [] });
    const result = await handler(makeClientEvent({}));
    expect(result).toEqual([]);
  });
});
