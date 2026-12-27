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

export function useCloudSaves(gameId: string) {
  const slots = ref<SaveSlotInfo[]>([]);
  const conflicts = ref<SaveConflictInfo[]>([]);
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

  return {
    slots,
    conflicts,
    loading,
    error,
    listSlots,
    createSlot,
    deleteSlot,
    backupSlot,
    restoreSlot,
    detectConflicts,
    resolveConflict,
  };
}
