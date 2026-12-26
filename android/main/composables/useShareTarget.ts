/**
 * Composable for handling Android share target intents.
 *
 * Allows the app to receive APK/XAPK/APKM files shared from other apps
 * (file managers, browsers, etc.) via Android's share sheet.
 */

export type ShareStatus =
  "pending" | "processing" | "ready" | "error" | "confirmed" | "dismissed";

export interface SharedApk {
  id: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  fileType: string;
  receivedAt: number;
  status: ShareStatus;
  packageName: string | null;
  versionCode: number | null;
  versionName: string | null;
  appLabel: string | null;
  error: string | null;
}

export interface ShareIntentResult {
  hasShare: boolean;
  fileName: string | null;
  mimeType: string | null;
  uri: string | null;
  fileSize: number | null;
  error: string | null;
}

async function getInvoke() {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

export function useShareTarget() {
  const pendingCount = ref(0);
  const pendingShares = ref<SharedApk[]>([]);

  /**
   * List all pending (actionable) shared APKs.
   */
  async function listPending(): Promise<SharedApk[]> {
    try {
      const invoke = await getInvoke();
      const shares = await invoke<SharedApk[]>("share_target_list_pending");
      pendingShares.value = shares;
      pendingCount.value = shares.length;
      return shares;
    } catch {
      return [];
    }
  }

  /**
   * List all shared APKs (including terminal states).
   */
  async function listAll(): Promise<SharedApk[]> {
    try {
      const invoke = await getInvoke();
      return await invoke<SharedApk[]>("share_target_list");
    } catch {
      return [];
    }
  }

  /**
   * Get a specific shared APK by ID.
   */
  async function getShare(id: string): Promise<SharedApk | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<SharedApk | null>("share_target_get", { id });
    } catch {
      return null;
    }
  }

  /**
   * Add a shared APK manually (e.g., from frontend file picker).
   */
  async function addShare(
    fileName: string,
    filePath: string,
    fileSize: number,
    mimeType: string,
  ): Promise<SharedApk | null> {
    try {
      const invoke = await getInvoke();
      const share = await invoke<SharedApk>("share_target_add", {
        fileName,
        filePath,
        fileSize,
        mimeType,
      });
      await listPending();
      return share;
    } catch {
      return null;
    }
  }

  /**
   * Confirm a shared APK (mark as confirmed, ready for processing).
   */
  async function confirmShare(id: string): Promise<SharedApk | null> {
    try {
      const invoke = await getInvoke();
      const share = await invoke<SharedApk>("share_target_confirm", { id });
      await listPending();
      return share;
    } catch {
      return null;
    }
  }

  /**
   * Dismiss a shared APK.
   */
  async function dismissShare(id: string): Promise<SharedApk | null> {
    try {
      const invoke = await getInvoke();
      const share = await invoke<SharedApk>("share_target_dismiss", { id });
      await listPending();
      return share;
    } catch {
      return null;
    }
  }

  /**
   * Remove a shared APK entirely.
   */
  async function removeShare(id: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("share_target_remove", { id });
      await listPending();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Set metadata on a shared APK (after parsing).
   */
  async function setMetadata(
    id: string,
    packageName: string,
    versionCode: number,
    versionName: string,
    appLabel: string,
  ): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("share_target_set_metadata", {
        id,
        packageName,
        versionCode,
        versionName,
        appLabel,
      });
      await listPending();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Set error on a shared APK.
   */
  async function setError(id: string, error: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      await invoke("share_target_set_error", { id, error });
      await listPending();
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Clear all terminal (confirmed/dismissed/error) shares.
   */
  async function clearTerminal(): Promise<number> {
    try {
      const invoke = await getInvoke();
      const count = await invoke<number>("share_target_clear_terminal");
      await listPending();
      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Clear all shares.
   */
  async function clearAll(): Promise<number> {
    try {
      const invoke = await getInvoke();
      const count = await invoke<number>("share_target_clear_all");
      pendingShares.value = [];
      pendingCount.value = 0;
      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Check if the app was launched from a share intent (Android).
   * If so, register the shared file.
   */
  async function checkLaunchIntent(): Promise<SharedApk | null> {
    try {
      const invoke = await getInvoke();
      const wasLaunched = await invoke<boolean>(
        "share_target_was_launched_from_share",
      );
      if (!wasLaunched) return null;

      const share = await invoke<SharedApk | null>(
        "share_target_register_intent",
      );
      if (share) {
        await listPending();
      }
      return share;
    } catch {
      return null;
    }
  }

  /**
   * Get share intent info from the current Android intent.
   */
  async function getIntentInfo(): Promise<ShareIntentResult | null> {
    try {
      const invoke = await getInvoke();
      return await invoke<ShareIntentResult>("share_target_get_intent_info");
    } catch {
      return null;
    }
  }

  /**
   * Detect file type from MIME type and file name.
   */
  async function detectFileType(
    mimeType: string,
    fileName: string,
  ): Promise<string> {
    try {
      const invoke = await getInvoke();
      return await invoke<string>("share_target_detect_file_type", {
        mimeType,
        fileName,
      });
    } catch {
      // Client-side fallback
      const ext = fileName.split(".").pop()?.toLowerCase() || "";
      if (
        mimeType === "application/vnd.android.package-archive" ||
        ext === "apk"
      ) {
        return "apk";
      }
      if (["xapk", "apkm", "apks", "aab"].includes(ext)) return ext;
      return "unknown";
    }
  }

  /**
   * Check if a MIME type is supported for sharing.
   */
  async function isSupportedMime(mimeType: string): Promise<boolean> {
    try {
      const invoke = await getInvoke();
      return await invoke<boolean>("share_target_is_supported_mime", {
        mimeType,
      });
    } catch {
      return [
        "application/vnd.android.package-archive",
        "application/zip",
        "application/octet-stream",
      ].includes(mimeType);
    }
  }

  /**
   * Refresh the pending shares list and count.
   */
  async function refresh(): Promise<void> {
    await listPending();
  }

  return {
    pendingCount: readonly(pendingCount),
    pendingShares: readonly(pendingShares),
    listPending,
    listAll,
    getShare,
    addShare,
    confirmShare,
    dismissShare,
    removeShare,
    setMetadata,
    setError,
    clearTerminal,
    clearAll,
    checkLaunchIntent,
    getIntentInfo,
    detectFileType,
    isSupportedMime,
    refresh,
  };
}
