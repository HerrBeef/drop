<template>
  <div class="p-4 pb-20">
    <div class="flex items-center justify-between mb-4">
      <h1 class="text-xl font-bold">Downloads</h1>
      <button
        v-if="hasFinished"
        @click="clearFinished"
        class="text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
      >
        Clear finished
      </button>
    </div>

    <!-- Summary bar -->
    <div
      v-if="summary && summary.total > 0"
      class="bg-zinc-900 rounded-lg p-3 mb-4 text-sm"
    >
      <div class="flex justify-between text-zinc-400">
        <span>
          {{ summary.downloading }} active · {{ summary.queued }} queued ·
          {{ summary.paused }} paused
        </span>
        <span
          >{{ formatBytes(summary.downloadedBytes) }} /
          {{ formatBytes(summary.totalBytes) }}</span
        >
      </div>
      <div class="mt-2 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
        <div
          class="h-full bg-blue-500 rounded-full transition-all"
          :style="{ width: `${overallProgress}%` }"
        />
      </div>
    </div>

    <!-- Empty state -->
    <div
      v-if="!downloads || downloads.length === 0"
      class="flex flex-col items-center justify-center py-16 text-zinc-500"
    >
      <ArrowDownTrayIcon class="h-16 w-16 mb-4" />
      <p class="text-lg">No active downloads</p>
      <p class="text-sm mt-1">Download progress will appear here</p>
    </div>

    <!-- Download list -->
    <div v-else class="space-y-3">
      <div
        v-for="task in downloads"
        :key="task.id"
        class="bg-zinc-900 rounded-lg p-4"
      >
        <div class="flex items-start justify-between mb-2">
          <div class="flex-1 min-w-0">
            <h3 class="font-medium truncate">{{ task.gameName }}</h3>
            <p class="text-xs text-zinc-500 mt-0.5">
              {{ formatBytes(task.downloadedBytes) }} /
              {{ formatBytes(task.totalBytes) }} ·
              {{ task.progressPercent?.toFixed(1) }}%
            </p>
          </div>
          <span
            class="text-xs px-2 py-0.5 rounded-full ml-2 flex-shrink-0"
            :class="statusClass(task.status)"
          >
            {{ statusLabel(task.status) }}
          </span>
        </div>

        <!-- Progress bar -->
        <div class="h-1.5 bg-zinc-800 rounded-full overflow-hidden mb-3">
          <div
            class="h-full rounded-full transition-all"
            :class="progressBarClass(task.status)"
            :style="{ width: `${task.progressPercent || 0}%` }"
          />
        </div>

        <!-- Error message -->
        <p v-if="task.errorMessage" class="text-xs text-red-400 mb-2">
          {{ task.errorMessage }}
        </p>

        <!-- Actions -->
        <div class="flex gap-2">
          <button
            v-if="task.status === 'downloading' || task.status === 'queued'"
            @click="pauseDownload(task.id)"
            class="flex-1 py-1.5 px-3 text-xs bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors"
          >
            Pause
          </button>
          <button
            v-if="task.status === 'paused'"
            @click="resumeDownload(task.id)"
            class="flex-1 py-1.5 px-3 text-xs bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors"
          >
            Resume
          </button>
          <button
            v-if="task.status !== 'completed' && task.status !== 'cancelled'"
            @click="cancelDownload(task.id)"
            class="flex-1 py-1.5 px-3 text-xs bg-zinc-800 hover:bg-red-900/50 text-red-400 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            v-if="
              task.status === 'completed' ||
              task.status === 'failed' ||
              task.status === 'cancelled'
            "
            @click="removeDownload(task.id)"
            class="flex-1 py-1.5 px-3 text-xs bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors"
          >
            Remove
          </button>
          <button
            v-if="task.status === 'completed'"
            @click="installDownload(task)"
            class="flex-1 py-1.5 px-3 text-xs bg-green-600 hover:bg-green-500 rounded-lg transition-colors"
          >
            Install
          </button>
        </div>
      </div>
    </div>

    <!-- Ready to Install (Downloaded APKs) -->
    <div v-if="downloadedApks.length > 0" class="mt-6">
      <div class="flex items-center justify-between mb-3">
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider"
        >
          Ready to Install
        </h2>
        <span class="text-xs text-zinc-500">
          {{ formatBytes(downloadedApksTotalSize) }}
        </span>
      </div>
      <div class="space-y-3">
        <div
          v-for="apk in downloadedApks"
          :key="apk.id"
          class="bg-zinc-900 rounded-lg p-4"
        >
          <div class="flex items-center gap-4">
            <div
              class="w-12 h-12 bg-zinc-800 rounded-lg flex items-center justify-center flex-shrink-0"
            >
              <ArrowDownTrayIcon class="h-6 w-6 text-green-500" />
            </div>
            <div class="flex-1 min-w-0">
              <h3 class="font-medium truncate">{{ apk.name }}</h3>
              <p class="text-xs text-zinc-500 mt-0.5">
                v{{ apk.versionName }} · {{ formatBytes(apk.sizeBytes) }}
                <span v-if="apk.fileType !== 'apk'" class="text-blue-400">
                  · {{ apk.fileType.toUpperCase() }}
                </span>
              </p>
            </div>
            <div class="flex gap-2 flex-shrink-0">
              <button
                @click="installApk(apk)"
                :disabled="installing === apk.id"
                class="py-2 px-4 bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
              >
                {{ installing === apk.id ? "..." : "Install" }}
              </button>
              <button
                @click="removeApk(apk.id)"
                class="py-2 px-3 bg-zinc-800 hover:bg-red-900/50 text-red-400 rounded-lg text-sm transition-colors"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </div>
      <button
        @click="clearDownloadedApks"
        class="mt-3 w-full py-2 text-xs text-zinc-500 hover:text-red-400 transition-colors"
      >
        Clear all downloaded files
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ArrowDownTrayIcon } from "@heroicons/vue/24/outline";

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function getInvoke(): Promise<Invoke> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

interface DownloadTask {
  id: string;
  gameId: string;
  gameName: string;
  versionId: string;
  url: string;
  destinationPath: string;
  status:
    "queued" | "downloading" | "paused" | "completed" | "failed" | "cancelled";
  totalBytes: number;
  downloadedBytes: number;
  errorMessage: string | null;
  progressPercent?: number;
}

interface DownloadSummary {
  total: number;
  queued: number;
  downloading: number;
  paused: number;
  completed: number;
  failed: number;
  totalBytes: number;
  downloadedBytes: number;
}

interface DownloadedApk {
  id: string;
  gameId: string;
  packageName: string;
  name: string;
  versionCode: number;
  versionName: string;
  filePath: string;
  sizeBytes: number;
  downloadedAt: number;
  fileType: string;
  checksum: string | null;
}

const downloads = ref<DownloadTask[]>([]);
const summary = ref<DownloadSummary | null>(null);
const downloadedApks = ref<DownloadedApk[]>([]);
const installing = ref<string | null>(null);

const downloadedApksTotalSize = computed(() =>
  downloadedApks.value.reduce((sum, apk) => sum + apk.sizeBytes, 0),
);

const hasFinished = computed(() =>
  downloads.value.some((t) =>
    ["completed", "failed", "cancelled"].includes(t.status),
  ),
);

const overallProgress = computed(() => {
  if (!summary.value || summary.value.totalBytes === 0) return 0;
  return (summary.value.downloadedBytes / summary.value.totalBytes) * 100;
});

async function refresh() {
  try {
    const invoke = await getInvoke();
    const [tasks, sum, apks] = await Promise.all([
      invoke<DownloadTask[]>("list_downloads"),
      invoke<DownloadSummary>("get_download_summary"),
      invoke<DownloadedApk[]>("downloaded_apks_list").catch(() => []),
    ]);

    // Fetch progress percent for each task
    downloads.value = await Promise.all(
      tasks.map(async (t: DownloadTask) => ({
        ...t,
        progressPercent: await invoke<number>("get_download_progress_percent", {
          id: t.id,
        }).catch(() => 0),
      })),
    );
    summary.value = sum;
    downloadedApks.value = apks;
  } catch {
    // Tauri not available (dev mode in browser)
    downloads.value = [];
    summary.value = null;
    downloadedApks.value = [];
  }
}

async function installApk(apk: DownloadedApk) {
  installing.value = apk.id;
  try {
    const invoke = await getInvoke();
    await invoke("install_apk_command", {
      apkPath: apk.filePath,
      packageName: apk.packageName,
    });
    // Remove from downloaded list after successful install
    await invoke("downloaded_apks_remove", { id: apk.id }).catch(() => {});
  } catch {
    // Ignore errors in dev mode
  } finally {
    installing.value = null;
    await refresh();
  }
}

async function removeApk(id: string) {
  try {
    const invoke = await getInvoke();
    await invoke("downloaded_apks_remove", { id });
  } catch {
    // Ignore errors
  }
  await refresh();
}

async function clearDownloadedApks() {
  try {
    const invoke = await getInvoke();
    await invoke("downloaded_apks_clear_all");
  } catch {
    // Ignore errors
  }
  await refresh();
}

async function pauseDownload(id: string) {
  const invoke = await getInvoke();
  await invoke("pause_download", { id }).catch(() => {});
  await refresh();
}

async function resumeDownload(id: string) {
  const invoke = await getInvoke();
  await invoke("resume_download", { id }).catch(() => {});
  await refresh();
}

async function cancelDownload(id: string) {
  const invoke = await getInvoke();
  await invoke("cancel_download", { id }).catch(() => {});
  await refresh();
}

async function removeDownload(id: string) {
  const invoke = await getInvoke();
  await invoke("remove_download", { id }).catch(() => {});
  await refresh();
}

async function clearFinished() {
  const invoke = await getInvoke();
  await invoke("clear_finished_downloads").catch(() => {});
  await refresh();
}

async function installDownload(task: DownloadTask) {
  const invoke = await getInvoke();
  // Package name would be extracted from APK metadata in a real implementation
  await invoke("install_apk_command", {
    apkPath: task.destinationPath,
    packageName: task.gameId,
  }).catch(() => {});
}

function statusClass(status: string): string {
  switch (status) {
    case "downloading":
      return "bg-blue-900/50 text-blue-400";
    case "queued":
      return "bg-zinc-800 text-zinc-400";
    case "paused":
      return "bg-yellow-900/50 text-yellow-400";
    case "completed":
      return "bg-green-900/50 text-green-400";
    case "failed":
      return "bg-red-900/50 text-red-400";
    case "cancelled":
      return "bg-zinc-800 text-zinc-500";
    default:
      return "bg-zinc-800 text-zinc-400";
  }
}

function progressBarClass(status: string): string {
  switch (status) {
    case "downloading":
      return "bg-blue-500";
    case "paused":
      return "bg-yellow-500";
    case "completed":
      return "bg-green-500";
    case "failed":
      return "bg-red-500";
    default:
      return "bg-zinc-600";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "downloading":
      return "Downloading";
    case "paused":
      return "Paused";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

onMounted(() => {
  refresh();
  // Poll for updates every 2 seconds
  const interval = setInterval(refresh, 2000);
  onUnmounted(() => clearInterval(interval));
});
</script>
