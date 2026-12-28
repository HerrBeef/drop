import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SaveSlotInfo, SaveConflictInfo, ScriptEntry } from "./cloud-saves";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

import { useCloudSaves } from "./cloud-saves";

const mockSlot: SaveSlotInfo = {
  gameId: "game-1",
  userId: "user-1",
  index: 0,
  createdAt: "2024-01-01T00:00:00Z",
  playtime: 3600,
  lastUsedClientId: "client-1",
  historyObjectIds: ["obj-1"],
  historyChecksums: ["abc123"],
};

describe("useCloudSaves", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
  });

  describe("listSlots", () => {
    it("fetches and returns slots", async () => {
      mocks.invoke.mockResolvedValue([mockSlot]);
      const { listSlots, slots, loading, error } = useCloudSaves("game-1");

      const result = await listSlots();
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_list", {
        gameId: "game-1",
      });
      expect(result).toEqual([mockSlot]);
      expect(slots.value).toEqual([mockSlot]);
      expect(loading.value).toBe(false);
      expect(error.value).toBeNull();
    });

    it("sets error on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("network error"));
      const { listSlots, error, loading } = useCloudSaves("game-1");

      const result = await listSlots();
      expect(result).toEqual([]);
      expect(error.value).toContain("Failed to list save slots");
      expect(loading.value).toBe(false);
    });
  });

  describe("createSlot", () => {
    it("creates a slot and refreshes the list", async () => {
      mocks.invoke
        .mockResolvedValueOnce(mockSlot)
        .mockResolvedValueOnce([mockSlot]);
      const { createSlot, slots } = useCloudSaves("game-1");

      const result = await createSlot();
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_create", {
        gameId: "game-1",
      });
      expect(result).toEqual(mockSlot);
      expect(slots.value).toEqual([mockSlot]);
    });

    it("returns null on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("create failed"));
      const { createSlot, error } = useCloudSaves("game-1");

      const result = await createSlot();
      expect(result).toBeNull();
      expect(error.value).toContain("Failed to create save slot");
    });
  });

  describe("deleteSlot", () => {
    it("deletes a slot and refreshes", async () => {
      mocks.invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
      const { deleteSlot } = useCloudSaves("game-1");

      const result = await deleteSlot(0);
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_delete", {
        gameId: "game-1",
        slotIndex: 0,
      });
      expect(result).toBe(true);
    });

    it("returns false on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("delete failed"));
      const { deleteSlot, error } = useCloudSaves("game-1");

      const result = await deleteSlot(0);
      expect(result).toBe(false);
      expect(error.value).toContain("Failed to delete save slot");
    });
  });

  describe("backupSlot", () => {
    it("backs up a slot", async () => {
      mocks.invoke.mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
      const { backupSlot } = useCloudSaves("game-1");

      const result = await backupSlot(0, ["/save/path"]);
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_backup", {
        gameId: "game-1",
        slotIndex: 0,
        paths: ["/save/path"],
      });
      expect(result).toBe(true);
    });

    it("returns false on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("backup failed"));
      const { backupSlot, error } = useCloudSaves("game-1");

      const result = await backupSlot(0, ["/save/path"]);
      expect(result).toBe(false);
      expect(error.value).toContain("Failed to back up save slot");
    });
  });

  describe("restoreSlot", () => {
    it("restores a slot and returns restored paths", async () => {
      mocks.invoke.mockResolvedValue(["/restored/path"]);
      const { restoreSlot } = useCloudSaves("game-1");

      const result = await restoreSlot(0);
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_restore", {
        gameId: "game-1",
        slotIndex: 0,
      });
      expect(result).toEqual(["/restored/path"]);
    });

    it("returns empty array on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("restore failed"));
      const { restoreSlot, error } = useCloudSaves("game-1");

      const result = await restoreSlot(0);
      expect(result).toEqual([]);
      expect(error.value).toContain("Failed to restore save slot");
    });
  });

  describe("detectConflicts", () => {
    const mockConflict: SaveConflictInfo = {
      slotIndex: 0,
      localChecksum: "aaa",
      remoteChecksum: "bbb",
      hasLocal: true,
      hasRemote: true,
    };

    it("detects conflicts", async () => {
      mocks.invoke.mockResolvedValue([mockConflict]);
      const { detectConflicts, conflicts } = useCloudSaves("game-1");

      const result = await detectConflicts(["/save/path"]);
      expect(mocks.invoke).toHaveBeenCalledWith(
        "cloud_saves_detect_conflicts",
        {
          gameId: "game-1",
          paths: ["/save/path"],
        },
      );
      expect(result).toEqual([mockConflict]);
      expect(conflicts.value).toEqual([mockConflict]);
    });

    it("returns empty array on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("detect failed"));
      const { detectConflicts, error } = useCloudSaves("game-1");

      const result = await detectConflicts(["/save/path"]);
      expect(result).toEqual([]);
      expect(error.value).toContain("Failed to detect conflicts");
    });
  });

  describe("resolveConflict", () => {
    it("resolves a conflict and removes it from the list", async () => {
      mocks.invoke
        .mockResolvedValueOnce("resolved")
        .mockResolvedValueOnce([]);
      const { resolveConflict, conflicts } = useCloudSaves("game-1");
      conflicts.value = [
        {
          slotIndex: 0,
          localChecksum: "aaa",
          remoteChecksum: "bbb",
          hasLocal: true,
          hasRemote: true,
        },
      ];

      const result = await resolveConflict(0, true, ["/save/path"]);
      expect(mocks.invoke).toHaveBeenCalledWith(
        "cloud_saves_resolve_conflict",
        {
          gameId: "game-1",
          slotIndex: 0,
          keepLocal: true,
          paths: ["/save/path"],
        },
      );
      expect(result).toBe("resolved");
      expect(conflicts.value).toEqual([]);
    });

    it("returns null on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("resolve failed"));
      const { resolveConflict, error } = useCloudSaves("game-1");

      const result = await resolveConflict(0, true, ["/save/path"]);
      expect(result).toBeNull();
      expect(error.value).toContain("Failed to resolve conflict");
    });
  });

  describe("listScripts", () => {
    const mockScript: ScriptEntry = {
      name: "Test Script",
      slug: "test-script",
      type: "rhai",
      downloadUrl: "https://example.com/script.rhai",
      htmlUrl: "https://example.com/script",
      averageRating: 4.5,
      totalRatings: 10,
      verificationStatus: "VERIFIED",
    };

    it("lists scripts", async () => {
      mocks.invoke.mockResolvedValue([mockScript]);
      const { listScripts, scripts } = useCloudSaves("game-1");

      const result = await listScripts();
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_list_scripts");
      expect(result).toEqual([mockScript]);
      expect(scripts.value).toEqual([mockScript]);
    });

    it("returns empty array on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("list failed"));
      const { listScripts, error } = useCloudSaves("game-1");

      const result = await listScripts();
      expect(result).toEqual([]);
      expect(error.value).toContain("Failed to list scripts");
    });
  });

  describe("getScript", () => {
    it("gets a script by slug", async () => {
      const mockContent = {
        name: "Test",
        slug: "test",
        type: "rhai" as const,
        content: "fn main() {}",
      };
      mocks.invoke.mockResolvedValue(mockContent);
      const { getScript } = useCloudSaves("game-1");

      const result = await getScript("test");
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_get_script", {
        slug: "test",
      });
      expect(result).toEqual(mockContent);
    });

    it("returns null on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("get failed"));
      const { getScript, error } = useCloudSaves("game-1");

      const result = await getScript("test");
      expect(result).toBeNull();
      expect(error.value).toContain("Failed to get script");
    });
  });

  describe("getScriptRatings", () => {
    it("gets script ratings", async () => {
      const mockRatings = {
        slug: "test",
        ratings: [],
        averageRating: 4.5,
        totalRatings: 10,
        verification: { status: "VERIFIED", notes: null },
        userRating: null,
      };
      mocks.invoke.mockResolvedValue(mockRatings);
      const { getScriptRatings } = useCloudSaves("game-1");

      const result = await getScriptRatings("test");
      expect(mocks.invoke).toHaveBeenCalledWith(
        "cloud_saves_get_script_ratings",
        { slug: "test" },
      );
      expect(result).toEqual(mockRatings);
    });

    it("returns null on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("ratings failed"));
      const { getScriptRatings, error } = useCloudSaves("game-1");

      const result = await getScriptRatings("test");
      expect(result).toBeNull();
      expect(error.value).toContain("Failed to get ratings");
    });
  });

  describe("submitRating", () => {
    it("submits a rating", async () => {
      mocks.invoke.mockResolvedValue(undefined);
      const { submitRating } = useCloudSaves("game-1");

      const result = await submitRating("test-script", 5, "Great!");
      expect(mocks.invoke).toHaveBeenCalledWith("cloud_saves_submit_rating", {
        slug: "test-script",
        rating: 5,
        comment: "Great!",
      });
      expect(result).toBe(true);
    });

    it("returns false on failure", async () => {
      mocks.invoke.mockRejectedValue(new Error("submit failed"));
      const { submitRating, error } = useCloudSaves("game-1");

      const result = await submitRating("test-script", 5);
      expect(result).toBe(false);
      expect(error.value).toContain("Failed to submit rating");
    });
  });

  describe("loading state", () => {
    it("toggles loading during async operations", async () => {
      let resolveInvoke: (value: unknown) => void;
      mocks.invoke.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveInvoke = resolve;
          }),
      );
      const { listSlots, loading } = useCloudSaves("game-1");

      const promise = listSlots();
      expect(loading.value).toBe(true);

      resolveInvoke!([]);
      await promise;
      expect(loading.value).toBe(false);
    });
  });
});
