<template>
  <div class="space-y-4">
    <div>
      <h3 class="text-base font-semibold text-zinc-100">Setup installers</h3>
      <p class="mt-1 text-sm text-zinc-400">
        These installers run in order after the base install. Installers for
        Windows games run inside the same Proton prefix as the game itself.
      </p>
    </div>

    <div
      v-if="error"
      role="alert"
      class="rounded-md bg-red-500/10 p-3 text-sm whitespace-pre-line text-red-200"
    >
      {{ error }}
    </div>

    <p v-if="loading" class="text-sm text-zinc-400">Loading installers…</p>
    <p v-else-if="setups.length === 0" class="text-sm text-zinc-400">
      No pending setup installers.
    </p>

    <ol v-else class="space-y-3">
      <li
        v-for="setup in setups"
        :key="setup.fingerprint"
        class="rounded-md bg-zinc-900 p-3 outline outline-1 outline-zinc-700"
      >
        <span
          class="flex flex-wrap items-center gap-x-2 text-sm font-medium text-zinc-100"
        >
          Installer {{ setup.position + 1 }}
          <span
            v-if="results.get(setup.fingerprint)?.success === true"
            class="rounded bg-green-500/10 px-2 py-0.5 text-xs text-green-200"
          >
            Completed
          </span>
          <span
            v-else-if="results.get(setup.fingerprint)?.success === false"
            class="rounded bg-red-500/10 px-2 py-0.5 text-xs text-red-200"
          >
            Failed
          </span>
        </span>
        <span class="mt-1 block text-xs text-zinc-400">
          {{ setup.platform }} target · {{ setup.hostPlatform }} host ·
          {{ setup.installMode }}
        </span>
        <pre
          class="mt-3 overflow-x-auto rounded bg-zinc-950 p-3 text-xs whitespace-pre-wrap break-all text-zinc-100"
          >{{ setup.command }}</pre
        >
        <p
          v-if="setup.lastError"
          class="mt-2 text-sm whitespace-pre-line text-red-300"
        >
          Last error: {{ setup.lastError }}
        </p>
      </li>
    </ol>

    <LoadingButton
      v-if="setups.length > 0"
      :loading="running"
      class="w-full sm:w-fit"
      @click="runChain"
    >
      Run installers in order
    </LoadingButton>
  </div>
</template>

<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { onMounted, onUnmounted } from "vue";
import type { PendingSetup, SetupRunReport } from "~/types";

const props = defineProps<{ gameId: string }>();
const setups = ref<PendingSetup[]>([]);
const results = ref<Map<string, { success: boolean; error: string | null }>>(
  new Map(),
);
const loading = ref(true);
const running = ref(false);
const error = ref<string | null>(null);
let unlisten: UnlistenFn | undefined;

async function refresh() {
  try {
    setups.value = await invoke<PendingSetup[]>("fetch_pending_setups", {
      gameId: props.gameId,
    });
    error.value = null;
  } catch (cause) {
    error.value = String(cause);
  } finally {
    loading.value = false;
  }
}

async function runChain() {
  running.value = true;
  error.value = null;
  const before = setups.value;
  try {
    const report = await invoke<SetupRunReport>("run_setup_chain", {
      gameId: props.gameId,
    });
    const newResults = new Map<
      string,
      { success: boolean; error: string | null }
    >();
    report.results.forEach((result, index) => {
      const setup = before[index];
      if (setup) {
        newResults.set(setup.fingerprint, {
          success: result.success,
          error: result.error,
        });
      }
    });
    results.value = newResults;
    await refresh();
    const failures = report.results.filter((result) => !result.success);
    if (failures.length > 0) {
      error.value = failures
        .map((result) => `${result.setupId}: ${result.error ?? "Unknown error"}`)
        .join("\n");
    }
  } catch (cause) {
    error.value = String(cause);
  } finally {
    running.value = false;
  }
}

onMounted(async () => {
  await refresh();
  unlisten = await listen(`update_game/${props.gameId}`, refresh);
});

onUnmounted(() => unlisten?.());

defineExpose({ refresh });
</script>
