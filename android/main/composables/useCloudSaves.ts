/**
 * Composable for managing cloud saves on Android.
 *
 * Provides access to local save slots and server sync operations.
 */

export interface SaveSlot {
  gameId: string;
  packageName: string;
  slotIndex: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  sizeBytes: number;
  checksum: string;
  localPath: string | null;
  remoteObjectId: string | null;
  syncStatus: SaveSyncStatus;
}

export type SaveSyncStatus =
  | "localOnly"
  | "synced"
  | "pendingUpload"
  | "pendingDownload"
  | "conflict"
  | "error";

export interface ServerSaveSlot {
  gameId: string;
  userId: string;
  index: number;
  createdAt: string;
  playtime: number;
  lastUsedClientId: string | null;
  historyObjectIds: string[];
  historyChecksums: string[];
}

export interface SyncResult {
  uploaded: number;
  downloaded: number;
  conflicts: number;
  errors: string[];
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useCloudSaves(packageName: string, gameId: string) {
  const slots = ref<SaveSlot[]>([]);
  const remoteSlots = ref<ServerSaveSlot[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const statusMessage = ref<string | null>(null);

  /** List local save slots for this game. */
  async function listSlots(): Promise<SaveSlot[]> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      const list = await invoke<SaveSlot[]>("saves_list_slots", {
        packageName,
      });
      slots.value = list;
      return list;
    } catch (e) {
      error.value = `Failed to list slots: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  /** List remote save slots from the server. */
  async function listRemoteSlots(): Promise<ServerSaveSlot[]> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      const list = await invoke<ServerSaveSlot[]>("saves_sync_list_remote", {
        gameId,
      });
      remoteSlots.value = list;
      return list;
    } catch (e) {
      error.value = `Failed to list remote slots: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  /** Create a new local save slot. */
  async function createSlot(
    slotIndex: number,
    name: string,
  ): Promise<SaveSlot | null> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      const slot = await invoke<SaveSlot>("saves_create_slot", {
        gameId,
        packageName,
        slotIndex,
        name,
      });
      await listSlots();
      return slot;
    } catch (e) {
      error.value = `Failed to create slot: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  /** Delete a local save slot. */
  async function deleteSlot(slotIndex: number): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      await invoke("saves_delete_slot", { packageName, slotIndex });
      await listSlots();
      return true;
    } catch (e) {
      error.value = `Failed to delete slot: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  /** Push all pending local saves to the server. */
  async function syncPush(): Promise<SyncResult | null> {
    loading.value = true;
    error.value = null;
    statusMessage.value = null;
    try {
      const invoke = await getInvoke();
      const result = await invoke<SyncResult>("saves_sync_push", {
        gameId,
        packageName,
      });
      statusMessage.value = `Uploaded ${result.uploaded} save(s)`;
      if (result.errors.length > 0) {
        error.value = result.errors.join("; ");
      }
      await listSlots();
      return result;
    } catch (e) {
      error.value = `Sync push failed: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  /** Pull a remote save from the server. */
  async function syncPull(
    slotIndex: number,
    targetDir: string,
  ): Promise<string[]> {
    loading.value = true;
    error.value = null;
    statusMessage.value = null;
    try {
      const invoke = await getInvoke();
      const restored = await invoke<string[]>("saves_sync_pull", {
        gameId,
        packageName,
        slotIndex,
        targetDir,
      });
      statusMessage.value = `Restored ${restored.length} file(s)`;
      await listSlots();
      return restored;
    } catch (e) {
      error.value = `Sync pull failed: ${e}`;
      return [];
    } finally {
      loading.value = false;
    }
  }

  /** Create a remote slot on the server. */
  async function createRemoteSlot(): Promise<ServerSaveSlot | null> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      const slot = await invoke<ServerSaveSlot>("saves_sync_create_remote", {
        gameId,
      });
      await listRemoteSlots();
      return slot;
    } catch (e) {
      error.value = `Failed to create remote slot: ${e}`;
      return null;
    } finally {
      loading.value = false;
    }
  }

  /** Delete a remote slot on the server. */
  async function deleteRemoteSlot(slotIndex: number): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      await invoke("saves_sync_delete_remote", { gameId, slotIndex });
      await listRemoteSlots();
      return true;
    } catch (e) {
      error.value = `Failed to delete remote slot: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  /** Get slots with conflicts. */
  async function getConflicts(): Promise<SaveSlot[]> {
    try {
      const invoke = await getInvoke();
      return await invoke<SaveSlot[]>("saves_conflicts");
    } catch {
      return [];
    }
  }

  /** Resolve a conflict by choosing local or remote. */
  async function resolveConflict(
    slotIndex: number,
    keepLocal: boolean,
  ): Promise<boolean> {
    loading.value = true;
    error.value = null;
    try {
      const invoke = await getInvoke();
      await invoke("saves_resolve_conflict", {
        packageName,
        slotIndex,
        keepLocal,
      });
      await listSlots();
      return true;
    } catch (e) {
      error.value = `Failed to resolve conflict: ${e}`;
      return false;
    } finally {
      loading.value = false;
    }
  }

  return {
    slots,
    remoteSlots,
    loading,
    error,
    statusMessage,
    listSlots,
    listRemoteSlots,
    createSlot,
    deleteSlot,
    syncPush,
    syncPull,
    createRemoteSlot,
    deleteRemoteSlot,
    getConflicts,
    resolveConflict,
  };
}
