<template>
  <div class="border-b border-zinc-700 py-5">
    <h3 class="text-base font-semibold font-display leading-6 text-zinc-100">
      General
    </h3>
  </div>

  <div class="mt-5 space-y-8">
    <div class="flex flex-row items-center justify-between">
      <div>
        <h3 class="text-sm font-medium leading-6 text-zinc-100">
          Start with system
        </h3>
        <p class="mt-1 text-sm leading-6 text-zinc-400">
          Headwater will automatically start when you log into your computer
        </p>
      </div>
      <Switch
        v-model="autostartEnabled"
        :class="[
          autostartEnabled ? 'bg-blue-600' : 'bg-zinc-700',
          'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
        ]"
      >
        <span
          :class="[
            autostartEnabled ? 'translate-x-5' : 'translate-x-0',
            'pointer-events-none relative inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
          ]"
        />
      </Switch>
    </div>

    <div class="flex flex-row items-center justify-between">
      <div>
        <h3 class="text-sm font-medium leading-6 text-zinc-100">
          Cloud save sync notifications
        </h3>
        <p class="mt-1 text-sm leading-6 text-zinc-400">
          Show a notification when cloud saves may need syncing
        </p>
      </div>
      <Switch
        v-model="autoSyncEnabled"
        :class="[
          autoSyncEnabled ? 'bg-blue-600' : 'bg-zinc-700',
          'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
        ]"
      >
        <span
          :class="[
            autoSyncEnabled ? 'translate-x-5' : 'translate-x-0',
            'pointer-events-none relative inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
          ]"
        />
      </Switch>
    </div>

    <!-- Sync All button -->
    <div
      v-if="autoSyncEnabled"
      class="flex flex-row items-center justify-between border-t border-zinc-700 pt-5"
    >
      <div>
        <h3 class="text-sm font-medium leading-6 text-zinc-100">
          Sync all cloud saves
        </h3>
        <p class="mt-1 text-sm leading-6 text-zinc-400">
          Back up save data for all games with auto-sync enabled
        </p>
        <p
          v-if="syncingAll"
          class="mt-1 text-sm leading-6 text-blue-400"
        >
          Syncing {{ syncAllProgress.current }}/{{ syncAllProgress.total }}:
          {{ syncAllProgress.currentGame }}
        </p>
        <p
          v-if="syncAllResult"
          class="mt-1 text-sm leading-6"
          :class="
            syncAllResult.failed > 0 ? 'text-orange-400' : 'text-green-400'
          "
        >
          Checked {{ syncAllResult.synced }} game(s)
          <span v-if="syncAllResult.failed > 0">
            , {{ syncAllResult.failed }} failed
          </span>
        </p>
        <div
          v-if="syncAllResult && syncAllResult.pendingGames.length > 0"
          class="mt-2 space-y-1"
        >
          <p class="text-xs text-zinc-400">Games with save slots:</p>
          <div
            v-for="pg in syncAllResult.pendingGames"
            :key="pg.id"
            class="text-xs text-zinc-500"
          >
            {{ pg.name }} ({{ pg.slotCount }} slot{{ pg.slotCount === 1 ? "" : "s" }})
          </div>
        </div>
      </div>
      <button
        type="button"
        :disabled="syncingAll"
        class="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        @click="handleSyncAll"
      >
        {{ syncingAll ? "Syncing..." : "Sync All" }}
      </button>
    </div>

    <!-- Per-game auto-sync configuration -->
    <div
      v-if="autoSyncEnabled && configuredGames.length > 0"
      class="border-t border-zinc-700 pt-5"
    >
      <h3 class="text-sm font-medium leading-6 text-zinc-100 mb-3">
        Per-game auto-sync
      </h3>
      <p class="text-sm leading-6 text-zinc-400 mb-4">
        Choose which games are included when syncing
      </p>
      <div class="space-y-3">
        <div
          v-for="game in configuredGames"
          :key="game.gameId"
          class="flex flex-row items-center justify-between"
        >
          <span class="text-sm text-zinc-300">{{ game.gameName }}</span>
          <Switch
            :model-value="game.enabled"
            :class="[
              game.enabled ? 'bg-blue-600' : 'bg-zinc-700',
              'relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out',
            ]"
            @update:model-value="
              (v: boolean) => setGameEnabled(game.gameId, game.gameName, v)
            "
          >
            <span
              :class="[
                game.enabled ? 'translate-x-5' : 'translate-x-0',
                'pointer-events-none relative inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
              ]"
            />
          </Switch>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Switch } from "@headlessui/vue";
import { invoke } from "@tauri-apps/api/core";
import { useAutoSync } from "~/composables/auto-sync";

defineProps<{}>();

const autostartEnabled = ref<boolean>(false);
const syncAllResult = ref<{
  synced: number;
  failed: number;
  errors: string[];
  pendingGames: Array<{ id: string; name: string; slotCount: number }>;
} | null>(null);

const {
  enabled: autoSyncEnabled,
  syncingAll,
  syncAllProgress,
  setEnabled: setAutoSyncEnabled,
  setGameEnabled,
  getConfiguredGames,
  syncAll,
} = useAutoSync();

const configuredGames = computed(() => getConfiguredGames());

// Load initial state
invoke("get_autostart_enabled").then((enabled) => {
  autostartEnabled.value = enabled as boolean;
});

// Watch for changes and update autostart
watch(autostartEnabled, async (newValue: boolean) => {
  try {
    await invoke("toggle_autostart", { enabled: newValue });
  } catch (error) {
    console.error("Failed to toggle autostart:", error);
    // Revert the toggle if it failed
    autostartEnabled.value = !newValue;
  }
});

// Watch for auto-sync changes
watch(autoSyncEnabled, (newValue: boolean) => {
  setAutoSyncEnabled(newValue);
});

async function handleSyncAll() {
  syncAllResult.value = null;
  try {
    // Fetch all games from the library
    const response = await invoke<{
      library: Array<{ id: string; mName: string }>;
    }>("fetch_library", { hardRefresh: false });
    syncAllResult.value = await syncAll(response.library);
  } catch (error) {
    console.error("Failed to sync all:", error);
    syncAllResult.value = {
      synced: 0,
      failed: 1,
      errors: [String(error)],
      pendingGames: [],
    };
  }
}
</script>
