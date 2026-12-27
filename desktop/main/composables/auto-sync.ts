import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

/**
 * Composable for handling automatic cloud save sync notifications.
 *
 * Listens for the `cloud-saves-sync-needed` event emitted by the backend
 * scheduler and shows a non-intrusive notification when sync is available.
 *
 * Supports per-game auto-sync configuration and a "Sync All" action.
 */

const STORAGE_KEY = "headwater-auto-sync-enabled";
const PER_GAME_STORAGE_KEY = "headwater-auto-sync-games";

export interface AutoSyncGameConfig {
  gameId: string;
  gameName: string;
  enabled: boolean;
}

export function useAutoSync() {
  const syncNeeded = ref(false);
  const enabled = ref(true);
  const lastNotified = ref<number | null>(null);
  const perGameConfig = ref<Map<string, AutoSyncGameConfig>>(new Map());
  const syncingAll = ref(false);
  const syncAllProgress = ref({ current: 0, total: 0, currentGame: "" });

  // Load preferences from localStorage
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) {
      enabled.value = stored === "true";
    }

    const storedGames = localStorage.getItem(PER_GAME_STORAGE_KEY);
    if (storedGames) {
      try {
        const parsed = JSON.parse(storedGames) as AutoSyncGameConfig[];
        perGameConfig.value = new Map(parsed.map((c) => [c.gameId, c]));
      } catch {
        // Ignore invalid stored config
      }
    }
  }

  function setEnabled(value: boolean) {
    enabled.value = value;
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, String(value));
    }
    if (!value) {
      syncNeeded.value = false;
    }
  }

  function setGameEnabled(gameId: string, gameName: string, value: boolean) {
    perGameConfig.value.set(gameId, { gameId, gameName, enabled: value });
    if (typeof window !== "undefined") {
      const configs = Array.from(perGameConfig.value.values());
      localStorage.setItem(PER_GAME_STORAGE_KEY, JSON.stringify(configs));
    }
  }

  function isGameEnabled(gameId: string): boolean {
    const config = perGameConfig.value.get(gameId);
    // Default to enabled if no explicit config exists
    return config?.enabled ?? true;
  }

  function getConfiguredGames(): AutoSyncGameConfig[] {
    return Array.from(perGameConfig.value.values());
  }

  function dismissNotification() {
    syncNeeded.value = false;
  }

  /**
   * Sync all games that have auto-sync enabled.
   * Returns a list of games that have save slots and need attention.
   */
  async function syncAll(
    games: Array<{ id: string; mName: string }>,
  ): Promise<{
    synced: number;
    failed: number;
    errors: string[];
    pendingGames: Array<{ id: string; name: string; slotCount: number }>;
  }> {
    syncingAll.value = true;
    const errors: string[] = [];
    const pendingGames: Array<{ id: string; name: string; slotCount: number }> =
      [];
    let synced = 0;
    let failed = 0;

    const enabledGames = games.filter((g) => isGameEnabled(g.id));
    syncAllProgress.value = {
      current: 0,
      total: enabledGames.length,
      currentGame: "",
    };

    for (const game of enabledGames) {
      syncAllProgress.value.currentGame = game.mName;
      try {
        const slots = await invoke<
          Array<{ gameId: string; index: number; historyObjectIds: string[] }>
        >("cloud_saves_list", { gameId: game.id });

        if (slots.length > 0) {
          pendingGames.push({
            id: game.id,
            name: game.mName,
            slotCount: slots.length,
          });
        }
        synced++;
      } catch (e) {
        failed++;
        errors.push(`${game.mName}: ${e}`);
      }
      syncAllProgress.value.current++;
    }

    syncingAll.value = false;
    syncAllProgress.value = { current: 0, total: 0, currentGame: "" };

    return { synced, failed, errors, pendingGames };
  }

  /**
   * Register the event listener. Call once from app.vue.
   */
  function setupListener() {
    listen("cloud-saves-sync-needed", () => {
      if (!enabled.value) return;

      // Throttle notifications to at most once per 5 minutes
      const now = Date.now();
      if (lastNotified.value && now - lastNotified.value < 5 * 60 * 1000) {
        return;
      }

      lastNotified.value = now;
      syncNeeded.value = true;

      createModal(
        ModalType.Notification,
        {
          title: "Cloud Save Sync Available",
          description:
            "Your cloud saves may be out of date. Open a game's save panel to sync your progress.",
          buttonText: "Dismiss",
        },
        (_e, close) => {
          dismissNotification();
          close();
        },
      );
    });
  }

  return {
    syncNeeded,
    enabled,
    perGameConfig,
    syncingAll,
    syncAllProgress,
    setEnabled,
    setGameEnabled,
    isGameEnabled,
    getConfiguredGames,
    dismissNotification,
    syncAll,
    setupListener,
  };
}
