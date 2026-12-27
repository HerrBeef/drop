import { invoke } from "@tauri-apps/api/core";

export interface SaveSlotInfo {
  gameId: string;
  userId: string;
  index: number;
  createdAt: string;
  playtime: number;
  lastUsedClientId: string | null;
  historyObjectIds: string[];
  historyChecksums: string[];
}

export interface SaveConflictInfo {
  slotIndex: number;
  localChecksum: string;
  remoteChecksum: string;
  hasLocal: boolean;
  hasRemote: boolean;
}

export interface ScriptEntry {
  name: string;
  slug: string;
  type: "rhai" | "ludusavi";
  downloadUrl: string;
  htmlUrl: string;
  averageRating: number;
  totalRatings: number;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED" | "NEEDS_WORK";
}

export interface ScriptContent {
  name: string;
  slug: string;
  type: "rhai" | "ludusavi";
  content: string;
}

export interface ScriptRatingEntry {
  rating: number;
  comment: string | null;
  createdAt: string;
  user: {
    username: string;
    displayName: string;
  };
}

export interface ScriptRatingInfo {
  slug: string;
  ratings: ScriptRatingEntry[];
  averageRating: number;
  totalRatings: number;
  verification: {
    status: string;
    notes: string | null;
  };
  userRating: number | null;
}

export function useCloudSaves(gameId: string) {
  const slots = ref<SaveSlotInfo[]>([]);
  const conflicts = ref<SaveConflictInfo[]>([]);
  const scripts = ref<ScriptEntry[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function listSlots(): Promise<SaveSlotInfo[]> {
    loading.value = true;
    error.value = null;
    try {
      const result = await invoke<SaveSlotInfo[]>("cloud_saves_list", {
        gameId,
      });
      slots.value = result;
      return result;
    } catch (e) {
      error.value = `Failed to list save slots: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  async function createSlot(): Promise<SaveSlotInfo | null> {
    loading.value = true;
    error.value = null;
    try {
      const slot = await invoke<SaveSlotInfo>("cloud_saves_create", {
        gameId,
      });
      await listSlots();
      return slot;
    } catch (e) {
      error.value = `Failed to create save slot: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  async function deleteSlot(slotIndex: number): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      await invoke("cloud_saves_delete", {
        gameId,
        slotIndex,
      });
      await listSlots();
      return true;
    } catch (e) {
      error.value = `Failed to delete save slot: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  async function backupSlot(
    slotIndex: number,
    paths: string[],
  ): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      await invoke("cloud_saves_backup", {
        gameId,
        slotIndex,
        paths,
      });
      await listSlots();
      return true;
    } catch (e) {
      error.value = `Failed to back up save slot: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  async function restoreSlot(slotIndex: number): Promise<string[]> {
    loading.value = true;
    error.value = null;
    try {
      const restored = await invoke<string[]>("cloud_saves_restore", {
        gameId,
        slotIndex,
      });
      return restored;
    } catch (e) {
      error.value = `Failed to restore save slot: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  async function detectConflicts(paths: string[]): Promise<SaveConflictInfo[]> {
    loading.value = true;
    error.value = null;
    try {
      const result = await invoke<SaveConflictInfo[]>(
        "cloud_saves_detect_conflicts",
        {
          gameId,
          paths,
        },
      );
      conflicts.value = result;
      return result;
    } catch (e) {
      error.value = `Failed to detect conflicts: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  async function resolveConflict(
    slotIndex: number,
    keepLocal: boolean,
    paths: string[],
  ): Promise<string | null> {
    loading.value = true;
    error.value = null;
    try {
      const message = await invoke<string>("cloud_saves_resolve_conflict", {
        gameId,
        slotIndex,
        keepLocal,
        paths,
      });
      await listSlots();
      conflicts.value = conflicts.value.filter(
        (c) => c.slotIndex !== slotIndex,
      );
      return message;
    } catch (e) {
      error.value = `Failed to resolve conflict: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  async function listScripts(): Promise<ScriptEntry[]> {
    loading.value = true;
    error.value = null;
    try {
      const result = await invoke<ScriptEntry[]>("cloud_saves_list_scripts");
      scripts.value = result;
      return result;
    } catch (e) {
      error.value = `Failed to list scripts: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  async function getScript(slug: string): Promise<ScriptContent | null> {
    loading.value = true;
    error.value = null;
    try {
      return await invoke<ScriptContent>("cloud_saves_get_script", { slug });
    } catch (e) {
      error.value = `Failed to get script: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  async function getScriptRatings(
    slug: string,
  ): Promise<ScriptRatingInfo | null> {
    loading.value = true;
    error.value = null;
    try {
      return await invoke<ScriptRatingInfo>("cloud_saves_get_script_ratings", {
        slug,
      });
    } catch (e) {
      error.value = `Failed to get ratings: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  async function submitRating(
    slug: string,
    rating: number,
    comment?: string,
  ): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      await invoke("cloud_saves_submit_rating", { slug, rating, comment });
      return true;
    } catch (e) {
      error.value = `Failed to submit rating: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  return {
    slots,
    conflicts,
    scripts,
    loading,
    error,
    listSlots,
    createSlot,
    deleteSlot,
    backupSlot,
    restoreSlot,
    detectConflicts,
    resolveConflict,
    listScripts,
    getScript,
    getScriptRatings,
    submitRating,
  };
}
