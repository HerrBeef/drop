<template>
  <div class="p-4 pb-20">
    <div class="flex items-center justify-between mb-4">
      <h1 class="text-xl font-bold">Games</h1>
      <span v-if="entries.length > 0" class="text-sm text-zinc-500">
        {{ entries.length }} installed
      </span>
    </div>

    <!-- Update banner -->
    <div
      v-if="availableUpdates.length > 0"
      class="bg-blue-900/30 border border-blue-800 rounded-lg p-4 mb-4"
    >
      <div class="flex items-center justify-between">
        <div>
          <p class="font-medium text-blue-300">
            {{ availableUpdates.length }} update{{
              availableUpdates.length > 1 ? "s" : ""
            }}
            available
          </p>
          <p class="text-xs text-blue-400 mt-0.5">
            {{ formatBytes(totalUpdateSize) }} total download
          </p>
        </div>
        <button
          @click="updateAll"
          :disabled="updatingAll"
          class="py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
        >
          {{ updatingAll ? "Updating..." : "Update All" }}
        </button>
      </div>
    </div>

    <!-- Empty state -->
    <div
      v-if="entries.length === 0"
      class="flex flex-col items-center justify-center py-16 text-zinc-500"
    >
      <Squares2X2Icon class="h-16 w-16 mb-4" />
      <p class="text-lg">No games installed</p>
      <p class="text-sm mt-1">Games you install will appear here</p>
      <NuxtLink
        to="/store"
        class="mt-6 py-2 px-6 bg-blue-600 hover:bg-blue-500 rounded-lg font-medium transition-colors"
      >
        Browse Store
      </NuxtLink>
    </div>

    <!-- Recently played section -->
    <div v-if="recentEntries.length > 0" class="mb-6">
      <h2
        class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
      >
        Recently Played
      </h2>
      <div class="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4">
        <div
          v-for="entry in recentEntries.slice(0, 5)"
          :key="entry.packageName"
          class="flex-shrink-0 w-28 cursor-pointer"
          @click="launchGame(entry)"
        >
          <div
            class="w-28 h-28 bg-zinc-800 rounded-lg flex items-center justify-center mb-2"
          >
            <PlayIcon class="h-10 w-10 text-zinc-600" />
          </div>
          <p class="text-xs truncate text-center">{{ entry.name }}</p>
        </div>
      </div>
    </div>

    <!-- All games grid -->
    <div v-if="entries.length > 0">
      <h2
        class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
      >
        All Games
      </h2>
      <div class="space-y-3">
        <div
          v-for="entry in entries"
          :key="entry.packageName"
          class="bg-zinc-900 rounded-lg p-4"
        >
          <div class="flex items-center gap-4">
            <div
              class="w-14 h-14 bg-zinc-800 rounded-lg flex items-center justify-center flex-shrink-0"
            >
              <PlayIcon class="h-7 w-7 text-zinc-600" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <h3 class="font-medium truncate">{{ entry.name }}</h3>
                <span
                  v-if="hasUpdate(entry.packageName)"
                  class="text-xs px-2 py-0.5 bg-blue-900/50 text-blue-400 rounded-full flex-shrink-0"
                >
                  Update
                </span>
              </div>
              <p class="text-xs text-zinc-500 mt-0.5">
                v{{ entry.versionName }} ({{ entry.versionCode }})
                <span v-if="hasUpdate(entry.packageName)" class="text-blue-400">
                  → {{ getAvailableVersion(entry.packageName) }}
                </span>
              </p>
              <p
                v-if="entry.totalPlaytimeSeconds > 0"
                class="text-xs text-zinc-500 mt-0.5"
              >
                {{ formatPlaytime(entry.totalPlaytimeSeconds) }} played
              </p>
            </div>
            <div class="flex flex-col gap-2 flex-shrink-0">
              <button
                v-if="hasUpdate(entry.packageName)"
                @click="updateGame(entry.packageName)"
                :disabled="updating === entry.packageName"
                class="py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
              >
                {{ updating === entry.packageName ? "..." : "Update" }}
              </button>
              <button
                @click="openCloudSaves(entry)"
                class="py-2 px-4 bg-zinc-700 hover:bg-zinc-600 rounded-lg text-sm font-medium transition-colors"
              >
                Saves
              </button>
              <button
                @click="launchGame(entry)"
                :disabled="launching === entry.packageName"
                class="py-2 px-4 bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
              >
                {{ launching === entry.packageName ? "..." : "Play" }}
              </button>
              <button
                v-if="isPlaying(entry.packageName)"
                @click="stopGame(entry.packageName)"
                class="py-1 px-4 bg-red-600 hover:bg-red-500 rounded-lg text-xs font-medium transition-colors"
              >
                Stop
              </button>
            </div>
          </div>

          <!-- Active session indicator -->
          <div
            v-if="isPlaying(entry.packageName)"
            class="mt-3 flex items-center gap-2 text-xs text-green-400"
          >
            <span class="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            Playing now ·
            {{ formatPlaytime(activeElapsed[entry.packageName] || 0) }}
          </div>
        </div>
      </div>
    </div>

    <!-- Cloud Saves Modal -->
    <CloudSavesModal
      v-model="cloudSavesOpen"
      :package-name="cloudSavesPackage"
      :game-id="cloudSavesGameId"
      :game-name="cloudSavesGameName"
    />
  </div>
</template>

<script setup lang="ts">
import { Squares2X2Icon, PlayIcon } from "@heroicons/vue/24/outline";

interface LibraryEntry {
  gameId: string;
  packageName: string;
  name: string;
  versionCode: number;
  versionName: string;
  iconPath: string | null;
  installedAt: number;
  lastLaunchedAt: number | null;
  totalPlaytimeSeconds: number;
}

interface LaunchResult {
  packageName: string;
  success: boolean;
  errorMessage: string | null;
}

interface AvailableUpdate {
  packageName: string;
  gameId: string;
  gameName: string;
  currentVersionCode: number;
  availableVersionCode: number;
  availableVersionName: string;
  downloadUrl: string;
  sizeBytes: number;
  changelog: string | null;
}

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function getInvoke(): Promise<Invoke> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

const entries = ref<LibraryEntry[]>([]);
const launching = ref<string | null>(null);
const updating = ref<string | null>(null);
const updatingAll = ref(false);
const activeSessions = ref<Set<string>>(new Set());
const activeElapsed = ref<Record<string, number>>({});
const availableUpdates = ref<AvailableUpdate[]>([]);

// Cloud saves modal state
const cloudSavesOpen = ref(false);
const cloudSavesPackage = ref("");
const cloudSavesGameId = ref("");
const cloudSavesGameName = ref("");

function openCloudSaves(entry: LibraryEntry) {
  cloudSavesPackage.value = entry.packageName;
  cloudSavesGameId.value = entry.gameId;
  cloudSavesGameName.value = entry.name;
  cloudSavesOpen.value = true;
}

const totalUpdateSize = computed(() =>
  availableUpdates.value.reduce((sum, u) => sum + u.sizeBytes, 0),
);

function hasUpdate(packageName: string): boolean {
  return availableUpdates.value.some((u) => u.packageName === packageName);
}

function getAvailableVersion(packageName: string): string {
  const update = availableUpdates.value.find(
    (u) => u.packageName === packageName,
  );
  return update?.availableVersionName || "";
}

const recentEntries = computed(() =>
  [...entries.value]
    .filter((e) => e.lastLaunchedAt !== null)
    .sort((a, b) => (b.lastLaunchedAt || 0) - (a.lastLaunchedAt || 0)),
);

function isPlaying(packageName: string): boolean {
  return activeSessions.value.has(packageName);
}

async function refresh() {
  try {
    const invoke = await getInvoke();
    entries.value = await invoke<LibraryEntry[]>("library_list_games");
    availableUpdates.value = await invoke<AvailableUpdate[]>(
      "updates_list_available",
    );

    // Check active sessions
    const active = await invoke<{ packageName: string }[]>(
      "playtime_list_active_sessions",
    );
    activeSessions.value = new Set(active.map((s) => s.packageName));
  } catch {
    // Tauri not available (browser dev mode)
    entries.value = [];
    availableUpdates.value = [];
  }
}

async function updateGame(packageName: string) {
  updating.value = packageName;
  try {
    const invoke = await getInvoke();
    await invoke("updates_create_task", { packageName });
    // In a real implementation, this would trigger the download
    // and installation pipeline
  } catch {
    // Ignore errors in dev mode
  } finally {
    updating.value = null;
    await refresh();
  }
}

async function updateAll() {
  updatingAll.value = true;
  try {
    const invoke = await getInvoke();
    await invoke("updates_create_all_tasks");
    // In a real implementation, this would trigger the download
    // and installation pipeline for all updates
  } catch {
    // Ignore errors in dev mode
  } finally {
    updatingAll.value = false;
    await refresh();
  }
}

async function launchGame(entry: LibraryEntry) {
  launching.value = entry.packageName;
  try {
    const invoke = await getInvoke();
    const result = await invoke<LaunchResult>("launch_game", {
      packageName: entry.packageName,
      gameId: entry.gameId,
    });
    if (result.success) {
      activeSessions.value.add(entry.packageName);
    }
  } catch {
    // Ignore errors in dev mode
  } finally {
    launching.value = null;
    await refresh();
  }
}

async function stopGame(packageName: string) {
  try {
    const invoke = await getInvoke();
    await invoke("stop_game", { packageName });
    activeSessions.value.delete(packageName);
  } catch {
    // Ignore errors in dev mode
  }
  await refresh();
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatPlaytime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

onMounted(() => {
  refresh();
  const interval = setInterval(refresh, 5000);
  onUnmounted(() => clearInterval(interval));
});
</script>
