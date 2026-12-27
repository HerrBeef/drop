<template>
  <ModalTemplate v-model="open" size-class="max-w-2xl">
    <template #default>
      <DialogTitle class="text-lg font-semibold text-zinc-100">
        Cloud Saves — {{ gameName }}
      </DialogTitle>

      <!-- Per-game auto-sync toggle -->
      <div
        class="flex flex-row items-center justify-between rounded-lg bg-zinc-800/50 p-3"
      >
        <div>
          <p class="text-sm font-medium text-zinc-100">
            Auto-sync this game
          </p>
          <p class="text-xs text-zinc-400">
            Include in "Sync All" and auto-sync notifications
          </p>
        </div>
        <Switch
          :model-value="autoSyncGameEnabled"
          :class="[
            autoSyncGameEnabled ? 'bg-blue-600' : 'bg-zinc-700',
            'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
          ]"
          @update:model-value="handleAutoSyncToggle"
        >
          <span
            :class="[
              autoSyncGameEnabled ? 'translate-x-5' : 'translate-x-0',
              'pointer-events-none relative inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
            ]"
          />
        </Switch>
      </div>

      <div v-if="error" class="rounded-md bg-red-600/10 p-4">
        <p class="text-sm text-red-500">{{ error }}</p>
      </div>

      <!-- Conflicts section -->
      <div v-if="conflicts.length > 0" class="space-y-3">
        <h3 class="text-sm font-semibold text-red-400 uppercase tracking-wider">
          Conflicts Detected
        </h3>
        <div
          v-for="conflict in conflicts"
          :key="conflict.slotIndex"
          class="rounded-lg bg-red-900/20 border border-red-800 p-4"
        >
          <p class="font-medium text-zinc-100">
            Slot {{ conflict.slotIndex + 1 }} — Local and remote differ
          </p>
          <p class="text-xs text-zinc-500 mt-1">
            Local: {{ conflict.localChecksum.slice(0, 12) }} · Remote:
            {{ conflict.remoteChecksum.slice(0, 12) }}
          </p>
          <div class="flex gap-x-2 mt-3">
            <button
              @click="() => handleResolveConflict(conflict.slotIndex, true)"
              :disabled="loading"
              class="rounded-md bg-yellow-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-yellow-700 disabled:opacity-50"
            >
              Keep Local
            </button>
            <button
              @click="() => handleResolveConflict(conflict.slotIndex, false)"
              :disabled="loading"
              class="rounded-md bg-zinc-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-600 disabled:opacity-50"
            >
              Keep Remote
            </button>
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <div
          v-if="slots.length === 0 && !loading"
          class="text-center py-8 text-zinc-400"
        >
          <CloudIcon class="mx-auto size-12 text-zinc-600" />
          <p class="mt-2">No cloud save slots yet</p>
          <p class="text-sm text-zinc-500">
            Create a slot to back up your save files
          </p>
        </div>

        <div
          v-for="slot in slots"
          :key="slot.index"
          class="rounded-lg bg-zinc-800/50 p-4 flex items-center justify-between"
        >
          <div>
            <p class="font-medium text-zinc-100">Slot {{ slot.index + 1 }}</p>
            <p class="text-sm text-zinc-400">
              Created {{ formatDate(slot.createdAt) }}
              <span v-if="slot.historyObjectIds.length > 0">
                · {{ slot.historyObjectIds.length }} backup(s)
              </span>
              <span v-else class="text-zinc-500">· empty</span>
            </p>
          </div>
          <div class="flex gap-x-2">
            <button
              @click="() => handleBackup(slot.index)"
              :disabled="loading"
              class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              title="Back up save files to this slot"
            >
              Back Up
            </button>
            <button
              v-if="slot.historyObjectIds.length > 0"
              @click="() => handleRestore(slot.index)"
              :disabled="loading"
              class="rounded-md bg-zinc-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-600 disabled:opacity-50"
              title="Restore save files from this slot"
            >
              Restore
            </button>
            <button
              @click="() => handleDelete(slot.index)"
              :disabled="loading"
              class="rounded-md bg-red-600/20 px-3 py-1.5 text-sm font-semibold text-red-400 hover:bg-red-600/30 disabled:opacity-50"
              title="Delete this slot"
            >
              <TrashIcon class="size-4" />
            </button>
          </div>
        </div>
      </div>

      <div v-if="statusMessage" class="rounded-md bg-green-600/10 p-4">
        <p class="text-sm text-green-500">{{ statusMessage }}</p>
      </div>
    </template>

    <template #buttons="{ close }">
      <LoadingButton
        @click="() => handleCreate()"
        :loading="loading"
        class="w-full sm:w-fit"
      >
        New Slot
      </LoadingButton>
      <button
        @click="() => (scriptBrowserOpen = true)"
        class="mt-2 w-full rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-600 sm:mt-0 sm:w-fit"
      >
        Browse Scripts
      </button>
      <button
        @click="() => handleCheckConflicts()"
        :disabled="loading"
        class="mt-2 w-full rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-600 disabled:opacity-50 sm:mt-0 sm:w-fit"
      >
        Check Conflicts
      </button>
      <button
        @click="close"
        class="mt-2 w-full rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-600 sm:mt-0 sm:w-fit"
      >
        Close
      </button>
    </template>
  </ModalTemplate>

  <ScriptBrowserModal v-model="scriptBrowserOpen" :game-id="gameId" />
</template>

<script setup lang="ts">
import { DialogTitle, Switch } from "@headlessui/vue";
import { CloudIcon, TrashIcon } from "@heroicons/vue/24/outline";
import { open as dialogOpen } from "@tauri-apps/plugin-dialog";
import { useCloudSaves } from "~/composables/cloud-saves";
import { useAutoSync } from "~/composables/auto-sync";

const open = defineModel<boolean>({ default: false });
const props = defineProps<{
  gameId: string;
  gameName: string;
}>();

const scriptBrowserOpen = ref(false);

const { isGameEnabled, setGameEnabled } = useAutoSync();
const autoSyncGameEnabled = ref(isGameEnabled(props.gameId));

function handleAutoSyncToggle(value: boolean) {
  autoSyncGameEnabled.value = value;
  setGameEnabled(props.gameId, props.gameName, value);
}

const {
  slots,
  conflicts,
  loading,
  error,
  listSlots,
  createSlot,
  deleteSlot,
  backupSlot,
  restoreSlot,
  detectConflicts,
  resolveConflict,
} = useCloudSaves(props.gameId);

const statusMessage = ref<string | null>(null);
const lastPaths = ref<string[]>([]);

watch(open, async (isOpen) => {
  if (isOpen) {
    statusMessage.value = null;
    await listSlots();
  }
});

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

async function handleCreate() {
  statusMessage.value = null;
  const slot = await createSlot();
  if (slot) {
    statusMessage.value = `Created save slot ${slot.index + 1}`;
  }
}

async function handleDelete(slotIndex: number) {
  statusMessage.value = null;
  const ok = await deleteSlot(slotIndex);
  if (ok) {
    statusMessage.value = `Deleted save slot ${slotIndex + 1}`;
  }
}

async function handleBackup(slotIndex: number) {
  statusMessage.value = null;
  const selected = await dialogOpen({
    multiple: true,
    directory: true,
    title: "Select save files/folders to back up",
  });

  if (!selected) return;

  const paths = Array.isArray(selected) ? selected : [selected];
  if (paths.length === 0) return;

  lastPaths.value = paths;
  const ok = await backupSlot(slotIndex, paths);
  if (ok) {
    statusMessage.value = `Backed up ${paths.length} path(s) to slot ${slotIndex + 1}`;
  }
}

async function handleRestore(slotIndex: number) {
  statusMessage.value = null;
  const restored = await restoreSlot(slotIndex);
  if (restored.length > 0) {
    statusMessage.value = `Restored ${restored.length} file(s) from slot ${slotIndex + 1}`;
  }
}

async function handleCheckConflicts() {
  statusMessage.value = null;
  const selected = await dialogOpen({
    multiple: true,
    directory: true,
    title: "Select local save files/folders to compare",
  });

  if (!selected) return;

  const paths = Array.isArray(selected) ? selected : [selected];
  if (paths.length === 0) return;

  lastPaths.value = paths;
  const found = await detectConflicts(paths);
  if (found.length === 0) {
    statusMessage.value = "No conflicts detected";
  }
}

async function handleResolveConflict(slotIndex: number, keepLocal: boolean) {
  statusMessage.value = null;
  const message = await resolveConflict(slotIndex, keepLocal, lastPaths.value);
  if (message) {
    statusMessage.value = message;
  }
}
</script>
