<template>
  <div class="p-4 pb-20">
    <h1 class="text-xl font-bold mb-6">Settings</h1>

    <div class="space-y-6">
      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Server
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-4">
          <div>
            <label class="block text-sm font-medium mb-1">Server URL</label>
            <input
              v-model="serverUrl"
              type="url"
              placeholder="https://headwater.example.com"
              class="w-full bg-zinc-800 border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <button
            @click="saveServerUrl"
            :disabled="saving"
            class="w-full py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg font-medium transition-colors"
          >
            {{ saving ? "Saving..." : "Save Server URL" }}
          </button>
          <p
            v-if="message"
            class="text-sm"
            :class="messageError ? 'text-red-400' : 'text-green-400'"
          >
            {{ message }}
          </p>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Device
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-zinc-400">Manufacturer</span>
            <span>{{ deviceInfo?.manufacturer || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Model</span>
            <span>{{ deviceInfo?.model || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Android Version</span>
            <span>{{ deviceInfo?.androidVersion || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">SDK</span>
            <span>{{ deviceInfo?.sdkInt || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">ABIs</span>
            <span>{{ deviceInfo?.supportedAbis?.join(", ") || "—" }}</span>
          </div>
        </div>
      </section>

      <section v-if="compatInfo">
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Display & Compatibility
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-zinc-400">Screen Class</span>
            <span>{{ formatScreenClass(compatInfo.screenSizeClass) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Smallest Width</span>
            <span>{{ compatInfo.smallestWidthDp }} dp</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Resolution</span>
            <span
              >{{ compatInfo.screenWidthPx }} ×
              {{ compatInfo.screenHeightPx }}</span
            >
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Density</span>
            <span
              >{{ compatInfo.densityDpi }} dpi ({{
                compatInfo.densityClass
              }})</span
            >
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Device Type</span>
            <span>{{ formatDeviceType(compatInfo) }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Android Version</span>
            <span
              >{{ compatInfo.androidVersion.versionRelease }} (SDK
              {{ compatInfo.androidVersion.sdkInt }})</span
            >
          </div>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Downloads
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4">
          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-sm">WiFi-only downloads</span>
            <input
              type="checkbox"
              class="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
              checked
            />
          </label>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Cloud Saves
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-3">
          <div class="flex justify-between text-sm">
            <span class="text-zinc-400">Total save data</span>
            <span>{{ formatBytes(savesTotalSize) }}</span>
          </div>
          <div class="flex justify-between text-sm">
            <span class="text-zinc-400">Pending uploads</span>
            <span>{{ pendingUploads.length }}</span>
          </div>
          <div
            v-if="conflicts.length > 0"
            class="flex justify-between text-sm text-yellow-400"
          >
            <span>Sync conflicts</span>
            <span>{{ conflicts.length }}</span>
          </div>
        </div>

        <!-- Auto-Sync Configuration -->
        <div class="bg-zinc-900 rounded-lg p-4 space-y-4 mt-3">
          <h3 class="text-sm font-semibold text-zinc-300">Auto-Sync</h3>

          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-sm">Enable auto-sync</span>
            <input
              v-model="autoSyncConfig.enabled"
              type="checkbox"
              class="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
            />
          </label>

          <div v-if="autoSyncConfig.enabled" class="space-y-3">
            <div>
              <label class="block text-sm text-zinc-400 mb-1">
                Sync interval
              </label>
              <select
                v-model="autoSyncConfig.intervalMinutes"
                class="w-full bg-zinc-800 border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-blue-500 focus:border-blue-500"
              >
                <option :value="5">Every 5 minutes</option>
                <option :value="15">Every 15 minutes</option>
                <option :value="30">Every 30 minutes</option>
                <option :value="60">Every hour</option>
              </select>
            </div>

            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-sm">Sync when app backgrounds</span>
              <input
                v-model="autoSyncConfig.syncOnBackground"
                type="checkbox"
                class="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
              />
            </label>

            <label class="flex items-center justify-between cursor-pointer">
              <span class="text-sm">WiFi only</span>
              <input
                v-model="autoSyncConfig.wifiOnly"
                type="checkbox"
                class="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
              />
            </label>
          </div>

          <!-- Status -->
          <div
            v-if="autoSyncStatus"
            class="border-t border-zinc-800 pt-3 space-y-2 text-sm"
          >
            <div class="flex justify-between">
              <span class="text-zinc-400">Status</span>
              <span
                :class="
                  autoSyncStatus.running ? 'text-green-400' : 'text-zinc-500'
                "
              >
                {{ autoSyncStatus.running ? "Running" : "Stopped" }}
              </span>
            </div>
            <div class="flex justify-between">
              <span class="text-zinc-400">Last sync</span>
              <span>{{ formatLastSync(autoSyncStatus.lastSyncAt) }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-zinc-400">Pending</span>
              <span>{{ autoSyncStatus.pendingCount }}</span>
            </div>
          </div>

          <!-- Actions -->
          <div class="flex gap-2">
            <button
              @click="saveAutoSyncConfig"
              :disabled="autoSyncSaving"
              class="flex-1 py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
            >
              {{ autoSyncSaving ? "..." : "Save" }}
            </button>
            <button
              @click="triggerAutoSync"
              :disabled="autoSyncSaving"
              class="flex-1 py-2 px-4 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
            >
              Sync Now
            </button>
          </div>

          <p
            v-if="autoSyncMessage"
            class="text-sm"
            :class="
              autoSyncMessage.includes('Failed') ||
              autoSyncMessage.includes('failed')
                ? 'text-red-400'
                : 'text-green-400'
            "
          >
            {{ autoSyncMessage }}
          </p>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Notifications
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-3">
          <div class="flex justify-between text-sm">
            <span class="text-zinc-400">Unread</span>
            <span>{{ unreadCount }}</span>
          </div>
          <button
            v-if="unreadCount > 0"
            @click="markAllRead"
            class="w-full py-2 px-4 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm transition-colors"
          >
            Mark all as read
          </button>
          <button
            v-if="notifications.length > 0"
            @click="clearNotifications"
            class="w-full py-2 px-4 bg-zinc-800 hover:bg-red-900/50 text-red-400 rounded-lg text-sm transition-colors"
          >
            Clear all notifications
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
interface DeviceInfo {
  manufacturer: string;
  model: string;
  device: string;
  androidVersion: string;
  sdkInt: number;
  supportedAbis: string[];
}

interface DeviceCompatibilityInfo {
  manufacturer: string;
  model: string;
  device: string;
  androidVersion: {
    sdkInt: number;
    versionRelease: string;
    codename: string;
  };
  supportedAbis: string[];
  screenSizeClass: string;
  smallestWidthDp: number;
  densityClass: string;
  densityDpi: number;
  screenWidthPx: number;
  screenHeightPx: number;
  isTablet: boolean;
  isTv: boolean;
  isFoldable: boolean;
}

interface SaveSlot {
  gameId: string;
  packageName: string;
  slotIndex: number;
  name: string;
  syncStatus: string;
}

interface AutoSyncConfig {
  enabled: boolean;
  intervalMinutes: number;
  syncOnBackground: boolean;
  wifiOnly: boolean;
}

interface AutoSyncStatus {
  enabled: boolean;
  running: boolean;
  intervalMinutes: number;
  lastSyncAt: number | null;
  pendingCount: number;
}

interface AppNotification {
  id: string;
  title: string;
  body: string;
  read: boolean;
}

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function getInvoke(): Promise<Invoke> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

const serverUrl = ref("");
const saving = ref(false);
const message = ref("");
const messageError = ref(false);
const deviceInfo = ref<DeviceInfo | null>(null);
const compatInfo = ref<DeviceCompatibilityInfo | null>(null);

const savesTotalSize = ref(0);
const pendingUploads = ref<SaveSlot[]>([]);
const conflicts = ref<SaveSlot[]>([]);
const notifications = ref<AppNotification[]>([]);
const unreadCount = ref(0);

// Auto-sync state
const autoSyncConfig = ref<AutoSyncConfig>({
  enabled: false,
  intervalMinutes: 15,
  syncOnBackground: true,
  wifiOnly: true,
});
const autoSyncStatus = ref<AutoSyncStatus | null>(null);
const autoSyncSaving = ref(false);
const autoSyncMessage = ref("");

onMounted(async () => {
  try {
    const invoke = await getInvoke();
    deviceInfo.value = await invoke<DeviceInfo>("get_device_info_command");
    compatInfo.value = await invoke<DeviceCompatibilityInfo>(
      "get_device_compatibility_info_command",
    );
    await refreshSystemInfo(invoke);
    await refreshAutoSync(invoke);
  } catch {
    // Tauri not available (browser dev mode)
  }
});

async function refreshSystemInfo(invoke: Invoke) {
  try {
    savesTotalSize.value = await invoke<number>("saves_total_size");
    pendingUploads.value = await invoke<SaveSlot[]>("saves_pending_uploads");
    conflicts.value = await invoke<SaveSlot[]>("saves_conflicts");
    notifications.value = await invoke<AppNotification[]>("notifications_list");
    unreadCount.value = await invoke<number>("notifications_unread_count");
  } catch {
    // Ignore errors
  }
}

async function refreshAutoSync(invoke: Invoke) {
  try {
    autoSyncConfig.value = await invoke<AutoSyncConfig>(
      "saves_auto_sync_get_config",
    );
    autoSyncStatus.value = await invoke<AutoSyncStatus>(
      "saves_auto_sync_status",
    );
  } catch {
    // Ignore errors
  }
}

async function saveAutoSyncConfig() {
  autoSyncSaving.value = true;
  autoSyncMessage.value = "";
  try {
    const invoke = await getInvoke();
    await invoke("saves_auto_sync_set_config", {
      config: autoSyncConfig.value,
    });
    await refreshAutoSync(invoke);
    autoSyncMessage.value = "Auto-sync settings saved";
  } catch (e) {
    autoSyncMessage.value = `Failed to save: ${e}`;
  } finally {
    autoSyncSaving.value = false;
  }
}

async function triggerAutoSync() {
  autoSyncSaving.value = true;
  autoSyncMessage.value = "";
  try {
    const invoke = await getInvoke();
    const uploaded = await invoke<number>("saves_auto_sync_trigger");
    autoSyncMessage.value =
      uploaded > 0 ? `Uploaded ${uploaded} save(s)` : "No pending saves";
    await refreshAutoSync(invoke);
    await refreshSystemInfo(invoke);
  } catch (e) {
    autoSyncMessage.value = `Sync failed: ${e}`;
  } finally {
    autoSyncSaving.value = false;
  }
}

function formatLastSync(timestamp: number | null): string {
  if (!timestamp) return "Never";
  const date = new Date(timestamp);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function saveServerUrl() {
  saving.value = true;
  message.value = "";
  messageError.value = false;

  try {
    const invoke = await getInvoke();
    await invoke("set_server_url", { url: serverUrl.value });
    message.value = "Server URL saved";
  } catch (e: unknown) {
    message.value =
      e instanceof Error ? e.message : "Failed to save server URL";
    messageError.value = true;
  } finally {
    saving.value = false;
  }
}

async function markAllRead() {
  try {
    const invoke = await getInvoke();
    await invoke("notifications_mark_all_read");
    await refreshSystemInfo(invoke);
  } catch {
    // Ignore errors
  }
}

async function clearNotifications() {
  try {
    const invoke = await getInvoke();
    await invoke("notifications_clear_all");
    await refreshSystemInfo(invoke);
  } catch {
    // Ignore errors
  }
}

function formatScreenClass(screenClass: string): string {
  const names: Record<string, string> = {
    compact: "Phone",
    medium: "Large Phone / Small Tablet",
    expanded: "Tablet",
    large: "Large Tablet / Foldable",
  };
  return names[screenClass] || screenClass;
}

function formatDeviceType(info: DeviceCompatibilityInfo): string {
  if (info.isTv) return "TV";
  if (info.isFoldable) return "Foldable";
  if (info.isTablet) return "Tablet";
  return "Phone";
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}
</script>
