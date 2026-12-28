import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => {
  const invoke = vi.fn();
  const listen = vi.fn();
  const createModal = vi.fn();

  (globalThis as Record<string, unknown>).createModal = createModal;
  (globalThis as Record<string, unknown>).ModalType = {
    Confirmation: 0,
    Notification: 1,
    TextInput: 2,
  };

  return { invoke, listen, createModal };
});

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

describe("useAutoSync", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMockState();
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.createModal.mockClear();
  });

  describe("initial state", () => {
    it("defaults to enabled with no sync needed", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { enabled, syncNeeded } = useAutoSync();
      expect(enabled.value).toBe(true);
      expect(syncNeeded.value).toBe(false);
    });

    it("loads enabled state from localStorage", async () => {
      localStorage.setItem("headwater-auto-sync-enabled", "false");
      const { useAutoSync } = await import("./auto-sync");
      const { enabled } = useAutoSync();
      expect(enabled.value).toBe(false);
    });

    it("loads per-game config from localStorage", async () => {
      const configs = [
        { gameId: "game-1", gameName: "Game 1", enabled: false },
        { gameId: "game-2", gameName: "Game 2", enabled: true },
      ];
      localStorage.setItem(
        "headwater-auto-sync-games",
        JSON.stringify(configs),
      );
      const { useAutoSync } = await import("./auto-sync");
      const { perGameConfig } = useAutoSync();
      expect(perGameConfig.value.size).toBe(2);
      expect(perGameConfig.value.get("game-1")?.enabled).toBe(false);
    });

    it("ignores invalid JSON in localStorage", async () => {
      localStorage.setItem("headwater-auto-sync-games", "not valid json");
      const { useAutoSync } = await import("./auto-sync");
      const { perGameConfig } = useAutoSync();
      expect(perGameConfig.value.size).toBe(0);
    });
  });

  describe("setEnabled", () => {
    it("updates enabled state and persists to localStorage", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { enabled, setEnabled } = useAutoSync();
      setEnabled(false);
      expect(enabled.value).toBe(false);
      expect(localStorage.getItem("headwater-auto-sync-enabled")).toBe("false");
    });

    it("clears syncNeeded when disabled", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { syncNeeded, setEnabled } = useAutoSync();
      syncNeeded.value = true;
      setEnabled(false);
      expect(syncNeeded.value).toBe(false);
    });
  });

  describe("setGameEnabled", () => {
    it("sets per-game config and persists", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { perGameConfig, setGameEnabled } = useAutoSync();
      setGameEnabled("game-1", "Game 1", false);
      expect(perGameConfig.value.get("game-1")?.enabled).toBe(false);

      const stored = JSON.parse(
        localStorage.getItem("headwater-auto-sync-games") || "[]",
      );
      expect(stored).toHaveLength(1);
      expect(stored[0].gameId).toBe("game-1");
    });
  });

  describe("isGameEnabled", () => {
    it("returns true for unconfigured games (default)", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { isGameEnabled } = useAutoSync();
      expect(isGameEnabled("unknown-game")).toBe(true);
    });

    it("returns the configured value", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { isGameEnabled, setGameEnabled } = useAutoSync();
      setGameEnabled("game-1", "Game 1", false);
      expect(isGameEnabled("game-1")).toBe(false);
      setGameEnabled("game-1", "Game 1", true);
      expect(isGameEnabled("game-1")).toBe(true);
    });
  });

  describe("getConfiguredGames", () => {
    it("returns empty array initially", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { getConfiguredGames } = useAutoSync();
      expect(getConfiguredGames()).toEqual([]);
    });

    it("returns all configured games", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { getConfiguredGames, setGameEnabled } = useAutoSync();
      setGameEnabled("game-1", "Game 1", true);
      setGameEnabled("game-2", "Game 2", false);
      const games = getConfiguredGames();
      expect(games).toHaveLength(2);
    });
  });

  describe("dismissNotification", () => {
    it("clears syncNeeded", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { syncNeeded, dismissNotification } = useAutoSync();
      syncNeeded.value = true;
      dismissNotification();
      expect(syncNeeded.value).toBe(false);
    });
  });

  describe("syncAll", () => {
    it("syncs all enabled games", async () => {
      const { useAutoSync } = await import("./auto-sync");
      mocks.invoke.mockResolvedValue([]);
      const { syncAll, syncingAll } = useAutoSync();

      const result = await syncAll([
        { id: "game-1", mName: "Game 1" },
        { id: "game-2", mName: "Game 2" },
      ]);

      expect(result.synced).toBe(2);
      expect(result.failed).toBe(0);
      expect(result.errors).toEqual([]);
      expect(result.pendingGames).toEqual([]);
      expect(syncingAll.value).toBe(false);
    });

    it("skips disabled games", async () => {
      const { useAutoSync } = await import("./auto-sync");
      mocks.invoke.mockResolvedValue([]);
      const { syncAll, setGameEnabled } = useAutoSync();
      setGameEnabled("game-1", "Game 1", false);

      const result = await syncAll([
        { id: "game-1", mName: "Game 1" },
        { id: "game-2", mName: "Game 2" },
      ]);

      expect(result.synced).toBe(1);
      expect(mocks.invoke).toHaveBeenCalledTimes(1);
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_list", {
        gameId: "game-2",
      });
    });

    it("tracks games with save slots as pending", async () => {
      const { useAutoSync } = await import("./auto-sync");
      mocks.invoke.mockResolvedValue([
        { gameId: "game-1", index: 0, historyObjectIds: ["obj-1"] },
      ]);
      const { syncAll } = useAutoSync();

      const result = await syncAll([{ id: "game-1", mName: "Game 1" }]);
      expect(result.pendingGames).toHaveLength(1);
      expect(result.pendingGames[0].slotCount).toBe(1);
    });

    it("collects errors for failed games", async () => {
      const { useAutoSync } = await import("./auto-sync");
      mocks.invoke.mockRejectedValue(new Error("sync failed"));
      const { syncAll } = useAutoSync();

      const result = await syncAll([{ id: "game-1", mName: "Game 1" }]);
      expect(result.synced).toBe(0);
      expect(result.failed).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain("Game 1");
    });

    it("resets progress after completion", async () => {
      const { useAutoSync } = await import("./auto-sync");
      mocks.invoke.mockResolvedValue([]);
      const { syncAll, syncAllProgress } = useAutoSync();

      await syncAll([{ id: "game-1", mName: "Game 1" }]);
      expect(syncAllProgress.value).toEqual({
        current: 0,
        total: 0,
        currentGame: "",
      });
    });
  });

  describe("setupListener", () => {
    it("registers a listener for cloud-saves-sync-needed", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { setupListener } = useAutoSync();
      setupListener();
      expect(mocks.listen).toHaveBeenCalledWith(
        "cloud-saves-sync-needed",
        expect.any(Function),
      );
    });

    it("shows notification when sync is needed and enabled", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { setupListener, syncNeeded } = useAutoSync();
      setupListener();

      const callback = mocks.listen.mock.calls[0][1];
      callback();

      expect(syncNeeded.value).toBe(true);
      expect(mocks.createModal).toHaveBeenCalledOnce();
    });

    it("does not show notification when disabled", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { setupListener, setEnabled, syncNeeded } = useAutoSync();
      setEnabled(false);
      setupListener();

      const callback = mocks.listen.mock.calls[0][1];
      callback();

      expect(syncNeeded.value).toBe(false);
      expect(mocks.createModal).not.toHaveBeenCalled();
    });

    it("throttles notifications to once per 5 minutes", async () => {
      const { useAutoSync } = await import("./auto-sync");
      const { setupListener } = useAutoSync();
      setupListener();

      const callback = mocks.listen.mock.calls[0][1];
      callback();
      expect(mocks.createModal).toHaveBeenCalledTimes(1);

      callback();
      expect(mocks.createModal).toHaveBeenCalledTimes(1);
    });
  });
});
