import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";
import homeHandler from "./home/index.get";
import servicesHandler from "./services/index.get";
import searchHandler from "./search/game.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameCount: vi.fn(),
  getHeadwaterVersion: vi.fn(),
  getUserStats: vi.fn(),
  fetchLibraries: vi.fn(),
  healthchecks: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { count: mocks.gameCount },
    $queryRaw: mocks.queryRaw,
  },
}));

vi.mock("~/server/internal/config/sys-conf", () => ({
  systemConfig: { getHeadwaterVersion: mocks.getHeadwaterVersion },
}));

vi.mock("~/server/internal/library", () => ({
  default: { fetchLibraries: mocks.fetchLibraries },
}));

vi.mock("~/server/internal/userstats", () => ({
  default: { getUserStats: mocks.getUserStats },
}));

vi.mock("~/server/internal/services", () => ({
  default: { healthchecks: mocks.healthchecks },
}));

describe("GET /api/v1/admin (admin check)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns true for admins", async () => {
    mocks.allowSystemACL.mockResolvedValue(true);
    expect(await handler(makeEvent({}))).toBe(true);
  });

  it("returns false for non-admins (no throw)", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    expect(await handler(makeEvent({}))).toBe(false);
  });
});

describe("GET /api/v1/admin/home", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.getHeadwaterVersion.mockReturnValue("0.4.0");
    mocks.gameCount.mockResolvedValue(42);
    mocks.getUserStats.mockResolvedValue({ totalUsers: 5 });
    mocks.fetchLibraries.mockResolvedValue([{ id: "lib-1" }]);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(homeHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns game count, version, user stats and sources", async () => {
    const result = await homeHandler(makeEvent({}));

    expect(result).toEqual({
      gameCount: 42,
      version: "0.4.0",
      userStats: { totalUsers: 5 },
      sources: [{ id: "lib-1" }],
    });
  });
});

describe("GET /api/v1/admin/services", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(servicesHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns service healthchecks", async () => {
    const health = [{ name: "db", healthy: true }];
    mocks.healthchecks.mockReturnValue(health);

    const result = await servicesHandler(makeEvent({}));

    expect(result).toEqual(health);
  });
});

describe("GET /api/v1/admin/search/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      searchHandler(makeEvent({ path: "/api/v1/admin/search/game?q=zelda" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when q is missing", async () => {
    await expect(
      searchHandler(makeEvent({ path: "/api/v1/admin/search/game" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns mapped search results", async () => {
    mocks.queryRaw.mockResolvedValue([
      {
        id: "g1",
        mName: "Zelda",
        mIconObjectId: "icon-1",
        mShortDescription: "An adventure",
        mReleased: "1998-11-21T00:00:00.000Z",
      },
    ]);

    const result = await searchHandler(
      makeEvent({ path: "/api/v1/admin/search/game?q=zelda" }),
    );

    expect(result).toEqual([
      {
        id: "g1",
        name: "Zelda",
        icon: "icon-1",
        description: "An adventure",
        year: 1998,
      },
    ]);
  });

  it("returns an empty array when nothing matches", async () => {
    mocks.queryRaw.mockResolvedValue([]);
    const result = await searchHandler(
      makeEvent({ path: "/api/v1/admin/search/game?q=zzz" }),
    );
    expect(result).toEqual([]);
  });
});
