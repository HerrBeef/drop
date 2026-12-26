/**
 * Composable for managing Android home screen widgets.
 *
 * Provides data and update mechanisms for:
 * - Continue Playing widget (last played game with launch button)
 * - Download Status widget (download progress and status)
 */

export type WidgetType = "continuePlaying" | "downloadStatus";

export interface ContinuePlayingData {
  gameId: string | null;
  gameName: string | null;
  packageName: string | null;
  iconPath: string | null;
  lastPlayedAt: number | null;
  totalPlaytimeSeconds: number;
  hasGame: boolean;
}

export interface DownloadStatusData {
  activeCount: number;
  pausedCount: number;
  queuedCount: number;
  totalBytes: number;
  downloadedBytes: number;
  currentGameName: string | null;
  isPaused: boolean;
}

export interface WidgetInfo {
  widgetType: WidgetType;
  providerName: string;
  layoutName: string;
  lastUpdated: number | null;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useWidgets() {
  const continuePlaying = ref<ContinuePlayingData | null>(null);
  const downloadStatus = ref<DownloadStatusData | null>(null);
  const availableWidgets = ref<WidgetInfo[]>([]);

  /**
   * List all available widgets.
   */
  async function listWidgets(): Promise<WidgetInfo[]> {
    try {
      const invoke = await getInvoke();
      const widgets = await invoke<WidgetInfo[]>("widgets_list");
      availableWidgets.value = widgets;
      return widgets;
    } catch {
      return [];
    }
  }

  /**
   * Get the continue playing widget data.
   */
  async function getContinuePlaying(): Promise<ContinuePlayingData | null> {
    try {
      const invoke = await getInvoke();
      const data = await invoke<ContinuePlayingData>(
        "widgets_get_continue_playing",
      );
      continuePlaying.value = data;
      return data;
    } catch {
      return null;
    }
  }

  /**
   * Update the continue playing widget data.
   */
  async function updateContinuePlaying(
    data: ContinuePlayingData,
  ): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("widgets_update_continue_playing", { data });
      continuePlaying.value = data;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Set the continue playing widget to a specific game.
   */
  async function setContinuePlayingGame(
    gameId: string,
    gameName: string,
    packageName: string,
    totalPlaytimeSeconds: number,
  ): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("widgets_set_continue_playing_game", {
        gameId,
        gameName,
        packageName,
        totalPlaytimeSeconds,
      });
      await getContinuePlaying();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Clear the continue playing widget.
   */
  async function clearContinuePlaying(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("widgets_clear_continue_playing");
      continuePlaying.value = null;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the download status widget data.
   */
  async function getDownloadStatus(): Promise<DownloadStatusData | null> {
    try {
      const invoke = await getInvoke();
      const data = await invoke<DownloadStatusData>(
        "widgets_get_download_status",
      );
      downloadStatus.value = data;
      return data;
    } catch {
      return null;
    }
  }

  /**
   * Update the download status widget data.
   */
  async function updateDownloadStatus(
    data: DownloadStatusData,
  ): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("widgets_update_download_status", { data });
      downloadStatus.value = data;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Clear the download status widget.
   */
  async function clearDownloadStatus(): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("widgets_clear_download_status");
      downloadStatus.value = null;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Refresh all widget data.
   */
  async function refresh(): Promise<void> {
    await listWidgets();
    await getContinuePlaying();
    await getDownloadStatus();
  }

  return {
    continuePlaying: readonly(continuePlaying),
    downloadStatus: readonly(downloadStatus),
    availableWidgets: readonly(availableWidgets),
    listWidgets,
    getContinuePlaying,
    updateContinuePlaying,
    setContinuePlayingGame,
    clearContinuePlaying,
    getDownloadStatus,
    updateDownloadStatus,
    clearDownloadStatus,
    refresh,
  };
}
