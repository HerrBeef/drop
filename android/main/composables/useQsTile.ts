/**
 * Composable for managing the Android Quick Settings tile state.
 *
 * The QS tile provides quick access to pause/resume all downloads
 * from the Android quick settings panel.
 */

export type QsTileState = "active" | "paused" | "idle";

export interface QsTileDownloadSummary {
  activeCount: number;
  pausedCount: number;
  queuedCount: number;
  totalBytes: number;
  downloadedBytes: number;
}

export interface QsTileStateResponse {
  state: QsTileState;
  label: string;
  subtitle: string | null;
  iconName: string;
  androidTileState: number;
  isGloballyPaused: boolean;
  summary: QsTileDownloadSummary;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useQsTile() {
  const tileState = ref<QsTileStateResponse | null>(null);
  const isPaused = ref(false);

  /**
   * Get the full QS tile state.
   */
  async function getState(): Promise<QsTileStateResponse | null> {
    try {
      const invoke = await getInvoke();
      const state = await invoke<QsTileStateResponse>("qs_tile_get_state");
      tileState.value = state;
      isPaused.value = state.isGloballyPaused;
      return state;
    } catch {
      return null;
    }
  }

  /**
   * Toggle the global pause state (simulates tile tap).
   * Returns the new pause state.
   */
  async function togglePause(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const paused = await invoke<boolean>("qs_tile_toggle_pause");
      isPaused.value = paused;
      await getState();
      return paused;
    } catch {
      return false;
    }
  }

  /**
   * Set the global pause state.
   */
  async function setPaused(paused: boolean): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("qs_tile_set_paused", { paused });
      isPaused.value = paused;
      await getState();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Check if downloads are globally paused.
   */
  async function checkPaused(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      const paused = await invoke<boolean>("qs_tile_is_paused");
      isPaused.value = paused;
      return paused;
    } catch {
      return false;
    }
  }

  /**
   * Update the download summary (call when download states change).
   */
  async function updateSummary(
    summary: QsTileDownloadSummary,
  ): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("qs_tile_update_summary", { summary });
      await getState();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the current download summary.
   */
  async function getSummary(): Promise<QsTileDownloadSummary | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<QsTileDownloadSummary>("qs_tile_get_summary");
    } catch {
      return null;
    }
  }

  /**
   * Get the tile label text.
   */
  async function getLabel(): Promise<string | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<string>("qs_tile_get_label");
    } catch {
      return null;
    }
  }

  /**
   * Get the tile subtitle text.
   */
  async function getSubtitle(): Promise<string | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<string | null>("qs_tile_get_subtitle");
    } catch {
      return null;
    }
  }

  /**
   * Refresh the tile state.
   */
  async function refresh(): Promise<void> {
    await getState();
  }

  return {
    tileState: readonly(tileState),
    isPaused: readonly(isPaused),
    getState,
    togglePause,
    setPaused,
    checkPaused,
    updateSummary,
    getSummary,
    getLabel,
    getSubtitle,
    refresh,
  };
}
