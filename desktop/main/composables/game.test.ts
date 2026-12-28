import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GameStatus, RawGameStatus, Game } from "~/types";
import { InstalledType } from "~/types";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

describe("parseStatus", () => {
  it("returns the first status when present", async () => {
    const { parseStatus } = await import("./game");
    const first: GameStatus = { type: "Remote" };
    const second: GameStatus = { type: "Queued" };
    const raw: RawGameStatus = [first, second];
    expect(parseStatus(raw)).toBe(first);
  });

  it("returns the second status when first is null", async () => {
    const { parseStatus } = await import("./game");
    const second: GameStatus = { type: "Downloading" };
    const raw: RawGameStatus = [null, second];
    expect(parseStatus(raw)).toBe(second);
  });

  it("returns an Installed status with data", async () => {
    const { parseStatus } = await import("./game");
    const installed: GameStatus = {
      type: "Installed",
      install_type: { type: InstalledType.Installed },
      version_id: "v1",
      install_dir: "/games/my-game",
      update_available: false,
    };
    const raw: RawGameStatus = [installed, null];
    expect(parseStatus(raw)).toBe(installed);
  });

  it("throws when both statuses are null", async () => {
    const { parseStatus } = await import("./game");
    const raw: RawGameStatus = [null, null];
    expect(() => parseStatus(raw)).toThrow("No game status");
  });

  it("prefers first over second when both are present", async () => {
    const { parseStatus } = await import("./game");
    const first: GameStatus = { type: "Running" };
    const second: GameStatus = { type: "Remote" };
    const raw: RawGameStatus = [first, second];
    expect(parseStatus(raw)).toBe(first);
    expect(parseStatus(raw)).not.toBe(second);
  });
});

describe("useGame", () => {
  const mockGame: Game = {
    id: "game-1",
    type: "Game",
    mName: "Test Game",
    mShortDescription: "A test",
    mDescription: "A test game",
    mIconObjectId: "icon-1",
    mBannerObjectId: "banner-1",
    mCoverObjectId: "cover-1",
    mImageLibraryObjectIds: [],
    mImageCarouselObjectIds: [],
    playtime: [],
  };

  beforeEach(() => {
    vi.resetModules();
    resetMockState();
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
  });

  it("fetches game data on first call", async () => {
    const { useGame } = await import("./game");
    mocks.invoke.mockResolvedValue({
      game: mockGame,
      status: [{ type: "Remote" }, null],
    });

    const result = await useGame("game-1");
    expect(mocks.invoke).toHaveBeenCalledWith("fetch_game", {
      gameId: "game-1",
    });
    expect(result.game).toEqual(mockGame);
    expect(result.status.value).toEqual({ type: "Remote" });
  });

  it("returns cached game on subsequent calls without re-fetching", async () => {
    const { useGame } = await import("./game");
    mocks.invoke.mockResolvedValue({
      game: mockGame,
      status: [{ type: "Remote" }, null],
    });

    await useGame("game-1");
    expect(mocks.invoke).toHaveBeenCalledTimes(1);

    const result = await useGame("game-1");
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    expect(result.game).toEqual(mockGame);
  });

  it("registers a listener for game updates", async () => {
    const { useGame } = await import("./game");
    mocks.invoke.mockResolvedValue({
      game: mockGame,
      status: [{ type: "Remote" }, null],
    });

    await useGame("game-1");
    expect(mocks.listen).toHaveBeenCalledWith(
      "update_game/game-1",
      expect.any(Function),
    );
  });

  it("updates status when a game update event is received", async () => {
    const { useGame } = await import("./game");
    mocks.invoke.mockResolvedValue({
      game: mockGame,
      status: [{ type: "Remote" }, null],
    });

    const result = await useGame("game-1");
    expect(result.status.value).toEqual({ type: "Remote" });

    const callback = mocks.listen.mock.calls[0][1];
    callback({
      payload: {
        status: [{ type: "Downloading" }, null],
      },
    });

    expect(result.status.value).toEqual({ type: "Downloading" });
  });

  it("handles different game ids independently", async () => {
    const { useGame } = await import("./game");
    const game2: Game = { ...mockGame, id: "game-2", mName: "Game 2" };

    mocks.invoke
      .mockResolvedValueOnce({
        game: mockGame,
        status: [{ type: "Remote" }, null],
      })
      .mockResolvedValueOnce({
        game: game2,
        status: [{ type: "Queued" }, null],
      });

    const result1 = await useGame("game-1");
    const result2 = await useGame("game-2");

    expect(result1.game.id).toBe("game-1");
    expect(result2.game.id).toBe("game-2");
    expect(result1.status.value).toEqual({ type: "Remote" });
    expect(result2.status.value).toEqual({ type: "Queued" });
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
  });

  it("propagates invoke errors", async () => {
    const { useGame } = await import("./game");
    mocks.invoke.mockRejectedValue(new Error("fetch failed"));
    await expect(useGame("game-1")).rejects.toThrow("fetch failed");
  });
});
