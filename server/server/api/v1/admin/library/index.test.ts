import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import libraryHandler from "./index.get";
import librariesHandler from "./libraries.get";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  fetchGamesWithStatus: vi.fn(),
  fetchUnimportedGames: vi.fn(),
  fetchLibraries: vi.fn(),
  gameCount: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/library", () => ({
  default: {
    fetchGamesWithStatus: mocks.fetchGamesWithStatus,
    fetchUnimportedGames: mocks.fetchUnimportedGames,
    fetchLibraries: mocks.fetchLibraries,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { game: { count: mocks.gameCount } },
}));

describe("GET /api/v1/admin/library", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.fetchGamesWithStatus.mockResolvedValue([]);
    mocks.gameCount.mockResolvedValue(0);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      libraryHandler(makeEvent({ path: "/api/v1/admin/library" })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("returns results and count", async () => {
    mocks.fetchGamesWithStatus.mockResolvedValue([{ id: "g1" }]);
    mocks.gameCount.mockResolvedValue(1);

    const result = await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library" }),
    );

    expect(result).toEqual({ results: [{ id: "g1" }], count: 1 });
  });

  it("caps the limit at 50", async () => {
    await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library?limit=200" }),
    );

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50 }),
    );
  });

  it("uses the default limit of 24", async () => {
    await libraryHandler(makeEvent({ path: "/api/v1/admin/library" }));

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({ take: 24 }),
    );
  });

  it("applies skip for pagination", async () => {
    await libraryHandler(makeEvent({ path: "/api/v1/admin/library?skip=24" }));

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 24 }),
    );
  });

  it("sorts by name when requested", async () => {
    await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library?sort=name&order=asc" }),
    );

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { mName: "asc" } }),
    );
  });

  it("applies a text query filter", async () => {
    await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library?query=zelda" }),
    );

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          mName: { contains: "zelda", mode: "insensitive" },
        }),
      }),
    );
  });

  it("applies the version.none filter", async () => {
    await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library?filters=version.none" }),
    );

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ versions: { none: {} } }),
      }),
    );
  });

  it("applies the metadata.featured filter", async () => {
    await libraryHandler(
      makeEvent({ path: "/api/v1/admin/library?filters=metadata.featured" }),
    );

    expect(mocks.fetchGamesWithStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ featured: true }),
      }),
    );
  });

  it("rejects an invalid sort with 400", async () => {
    await expect(
      libraryHandler(makeEvent({ path: "/api/v1/admin/library?sort=bogus" })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("GET /api/v1/admin/library/libraries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(librariesHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns unimported games and whether libraries exist", async () => {
    mocks.fetchUnimportedGames.mockResolvedValue({ lib1: ["gameA"] });
    mocks.fetchLibraries.mockResolvedValue([{ id: "lib1" }]);

    const result = await librariesHandler(makeEvent({}));

    expect(result).toEqual({
      unimportedGames: { lib1: ["gameA"] },
      hasLibraries: true,
    });
  });

  it("reports hasLibraries false when none exist", async () => {
    mocks.fetchUnimportedGames.mockResolvedValue({});
    mocks.fetchLibraries.mockResolvedValue([]);

    const result = await librariesHandler(makeEvent({}));

    expect(result.hasLibraries).toBe(false);
  });
});
