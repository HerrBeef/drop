import { listen } from "@tauri-apps/api/event";

/**
 * Composable for handling automatic cloud save sync notifications.
 *
 * Listens for the `cloud-saves-sync-needed` event emitted by the backend
 * scheduler and shows a non-intrusive notification when sync is available.
 */

const STORAGE_KEY = "headwater-auto-sync-enabled";

export function useAutoSync() {
  const syncNeeded = ref(false);
  const enabled = ref(true);
  const lastNotified = ref<number | null>(null);

  // Load preference from localStorage
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored !== null) {
      enabled.value = stored === "true";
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

  function dismissNotification() {
    syncNeeded.value = false;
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
    setEnabled,
    dismissNotification,
    setupListener,
  };
}
