<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-200"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-150"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="open"
        class="fixed inset-0 z-50 bg-zinc-950/75"
        @click="open = false"
      />
    </Transition>
    <Transition
      enter-active-class="transition-transform duration-300"
      enter-from-class="translate-y-full"
      enter-to-class="translate-y-0"
      leave-active-class="transition-transform duration-200"
      leave-from-class="translate-y-0"
      leave-to-class="translate-y-full"
    >
      <div
        v-if="open"
        class="fixed bottom-0 left-0 right-0 z-50 bg-zinc-900 rounded-t-2xl max-h-[80vh] overflow-y-auto"
      >
        <!-- Header -->
        <div
          class="sticky top-0 bg-zinc-900 px-4 py-4 border-b border-zinc-800 flex items-center justify-between"
        >
          <h2 class="text-lg font-semibold">Cloud Saves</h2>
          <button
            @click="open = false"
            class="p-1 text-zinc-400 hover:text-zinc-200"
          >
            <XMarkIcon class="h-6 w-6" />
          </button>
        </div>

        <div class="p-4 space-y-4">
          <!-- Game name -->
          <p class="text-sm text-zinc-400">{{ gameName }}</p>

          <!-- Error message -->
          <div
            v-if="error"
            class="rounded-lg bg-red-900/30 border border-red-800 p-3"
          >
            <p class="text-sm text-red-400">{{ error }}</p>
          </div>

          <!-- Status message -->
          <div
            v-if="statusMessage"
            class="rounded-lg bg-green-900/30 border border-green-800 p-3"
          >
            <p class="text-sm text-green-400">{{ statusMessage }}</p>
          </div>

          <!-- Sync actions -->
          <div class="flex gap-2">
            <button
              @click="handleSyncPush"
              :disabled="loading"
              class="flex-1 py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
            >
              {{ loading ? "..." : "Sync Now" }}
            </button>
            <button
              @click="() => (scriptBrowserOpen = true)"
              class="py-2 px-4 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm font-medium transition-colors"
            >
              Scripts
            </button>
            <button
              @click="handleRefresh"
              :disabled="loading"
              class="py-2 px-4 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors"
            >
              Refresh
            </button>
          </div>

          <!-- Local slots -->
          <div>
            <h3
              class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-2"
            >
              Local Slots
            </h3>
            <div
              v-if="slots.length === 0 && !loading"
              class="text-center py-6 text-zinc-500"
            >
              <CloudIcon class="mx-auto h-10 w-10 mb-2 text-zinc-600" />
              <p class="text-sm">No local save slots</p>
            </div>
            <div v-else class="space-y-2">
              <div
                v-for="slot in slots"
                :key="slot.slotIndex"
                class="bg-zinc-800 rounded-lg p-3 flex items-center justify-between"
              >
                <div class="min-w-0">
                  <p class="font-medium text-sm truncate">
                    Slot {{ slot.slotIndex + 1 }} — {{ slot.name }}
                  </p>
                  <p class="text-xs text-zinc-500 mt-0.5">
                    <span :class="syncStatusClass(slot.syncStatus)">
                      {{ formatSyncStatus(slot.syncStatus) }}
                    </span>
                    <span v-if="slot.sizeBytes > 0">
                      · {{ formatBytes(slot.sizeBytes) }}
                    </span>
                  </p>
                </div>
                <div class="flex gap-1 flex-shrink-0">
                  <button
                    v-if="slot.syncStatus === 'conflict'"
                    @click="handleResolveConflict(slot.slotIndex, true)"
                    :disabled="loading"
                    class="py-1 px-2 bg-yellow-600 hover:bg-yellow-500 disabled:opacity-50 rounded text-xs font-medium"
                  >
                    Keep Local
                  </button>
                  <button
                    v-if="slot.syncStatus === 'conflict'"
                    @click="handleResolveConflict(slot.slotIndex, false)"
                    :disabled="loading"
                    class="py-1 px-2 bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 rounded text-xs font-medium"
                  >
                    Keep Remote
                  </button>
                  <button
                    @click="handleDeleteSlot(slot.slotIndex)"
                    :disabled="loading"
                    class="p-1 text-red-400 hover:text-red-300 disabled:opacity-50"
                  >
                    <TrashIcon class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Remote slots -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <h3
                class="text-sm font-semibold text-zinc-400 uppercase tracking-wider"
              >
                Remote Slots
              </h3>
              <button
                @click="handleCreateRemote"
                :disabled="loading"
                class="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50"
              >
                + New
              </button>
            </div>
            <div
              v-if="remoteSlots.length === 0 && !loading"
              class="text-center py-6 text-zinc-500"
            >
              <p class="text-sm">No remote save slots</p>
            </div>
            <div v-else class="space-y-2">
              <div
                v-for="slot in remoteSlots"
                :key="slot.index"
                class="bg-zinc-800 rounded-lg p-3 flex items-center justify-between"
              >
                <div class="min-w-0">
                  <p class="font-medium text-sm">Slot {{ slot.index + 1 }}</p>
                  <p class="text-xs text-zinc-500 mt-0.5">
                    {{ formatDate(slot.createdAt) }}
                    <span v-if="slot.historyObjectIds.length > 0">
                      · {{ slot.historyObjectIds.length }} backup(s)
                    </span>
                  </p>
                </div>
                <div class="flex gap-1 flex-shrink-0">
                  <button
                    v-if="slot.historyObjectIds.length > 0"
                    @click="handlePull(slot.index)"
                    :disabled="loading"
                    class="py-1 px-3 bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded text-xs font-medium"
                  >
                    Restore
                  </button>
                  <button
                    @click="handleDeleteRemote(slot.index)"
                    :disabled="loading"
                    class="p-1 text-red-400 hover:text-red-300 disabled:opacity-50"
                  >
                    <TrashIcon class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>

  <ScriptBrowserModal
    v-model="scriptBrowserOpen"
    :package-name="packageName"
    :game-id="gameId"
  />
</template>

<script setup lang="ts">
import { XMarkIcon, TrashIcon, CloudIcon } from "@heroicons/vue/24/outline";
import {
  useCloudSaves,
  type SaveSyncStatus,
} from "~/composables/useCloudSaves";

const open = defineModel<boolean>({ default: false });
const props = defineProps<{
  packageName: string;
  gameId: string;
  gameName: string;
}>();

const scriptBrowserOpen = ref(false);

const {
  slots,
  remoteSlots,
  loading,
  error,
  statusMessage,
  listSlots,
  listRemoteSlots,
  deleteSlot,
  syncPush,
  syncPull,
  createRemoteSlot,
  deleteRemoteSlot,
  resolveConflict,
} = useCloudSaves(props.packageName, props.gameId);

watch(open, async (isOpen) => {
  if (isOpen) {
    statusMessage.value = null;
    error.value = null;
    await handleRefresh();
  }
});

async function handleRefresh() {
  await Promise.all([listSlots(), listRemoteSlots()]);
}

async function handleSyncPush() {
  await syncPush();
}

async function handleDeleteSlot(slotIndex: number) {
  await deleteSlot(slotIndex);
}

async function handleCreateRemote() {
  await createRemoteSlot();
}

async function handleDeleteRemote(slotIndex: number) {
  await deleteRemoteSlot(slotIndex);
}

async function handlePull(slotIndex: number) {
  // Use app-private external files directory for restore target
  const targetDir = `/storage/emulated/0/Android/data/${props.packageName}/files/saves/restored`;
  await syncPull(slotIndex, targetDir);
}

async function handleResolveConflict(slotIndex: number, keepLocal: boolean) {
  await resolveConflict(slotIndex, keepLocal);
}

function formatSyncStatus(status: SaveSyncStatus): string {
  const labels: Record<SaveSyncStatus, string> = {
    localOnly: "Local only",
    synced: "Synced",
    pendingUpload: "Pending upload",
    pendingDownload: "Pending download",
    conflict: "Conflict",
    error: "Error",
  };
  return labels[status] || status;
}

function syncStatusClass(status: SaveSyncStatus): string {
  const classes: Record<SaveSyncStatus, string> = {
    localOnly: "text-zinc-400",
    synced: "text-green-400",
    pendingUpload: "text-yellow-400",
    pendingDownload: "text-blue-400",
    conflict: "text-red-400",
    error: "text-red-400",
  };
  return classes[status] || "text-zinc-400";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
</script>
