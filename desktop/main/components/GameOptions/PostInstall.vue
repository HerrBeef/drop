<template>
  <div class="space-y-4">
    <div>
      <h3 class="text-base font-semibold text-zinc-100">
        Post-install scripts
      </h3>
      <p class="mt-1 text-sm text-zinc-400">
        Review each command before running it. Scripts execute with your user's
        permissions.
      </p>
    </div>

    <div
      v-if="error"
      role="alert"
      class="rounded-md bg-red-500/10 p-3 text-sm whitespace-pre-line text-red-200"
    >
      {{ error }}
    </div>

    <p v-if="loading" class="text-sm text-zinc-400">Loading scripts…</p>
    <p v-else-if="scripts.length === 0" class="text-sm text-zinc-400">
      No pending post-install scripts.
    </p>

    <ul v-else class="space-y-3">
      <li
        v-for="script in scripts"
        :key="script.scriptId"
        class="rounded-md bg-zinc-900 p-3 outline outline-1 outline-zinc-700"
      >
        <label class="flex items-start gap-x-3">
          <input
            v-model="selected"
            type="checkbox"
            :value="script.scriptId"
            class="mt-1 size-4 shrink-0 rounded border-zinc-600 bg-zinc-800 text-blue-600 focus:ring-blue-600"
          />
          <span class="min-w-0 flex-1">
            <span
              class="flex flex-wrap items-center gap-x-2 text-sm font-medium text-zinc-100"
            >
              Script {{ script.position + 1 }}
              <span
                v-if="script.required"
                class="rounded bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200"
              >
                Required
              </span>
              <span v-else class="text-xs text-zinc-400">Optional</span>
            </span>
            <span class="mt-1 block text-xs text-zinc-400">
              {{ script.platform }} target · {{ script.hostPlatform }} host ·
              {{ script.installMode }}
            </span>
          </span>
        </label>
        <pre
          class="mt-3 overflow-x-auto rounded bg-zinc-950 p-3 text-xs whitespace-pre-wrap break-all text-zinc-100"
          >{{ script.command }}</pre
        >
        <p class="mt-2 text-xs break-all text-zinc-500">
          Fingerprint: {{ script.fingerprint }}
        </p>
        <p
          v-if="script.lastError"
          class="mt-2 text-sm whitespace-pre-line text-red-300"
        >
          Last error: {{ script.lastError }}
        </p>
      </li>
    </ul>

    <LoadingButton
      v-if="scripts.length > 0"
      :loading="running"
      :disabled="selected.length === 0"
      class="w-full sm:w-fit"
      @click="runSelected"
    >
      Run selected scripts
    </LoadingButton>
  </div>
</template>

<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { onMounted, onUnmounted } from "vue";
import type { PendingPostInstallScript, PostInstallRunReport } from "~/types";

const props = defineProps<{ gameId: string }>();
const scripts = ref<PendingPostInstallScript[]>([]);
const selected = ref<string[]>([]);
const loading = ref(true);
const running = ref(false);
const error = ref<string | null>(null);
let unlisten: UnlistenFn | undefined;

async function refresh() {
  try {
    const pending = await invoke<PendingPostInstallScript[]>(
      "fetch_pending_post_install_scripts",
      { gameId: props.gameId },
    );
    scripts.value = pending;
    selected.value = selected.value.filter((scriptId) =>
      pending.some((script) => script.scriptId === scriptId),
    );
    error.value = null;
  } catch (cause) {
    error.value = String(cause);
  } finally {
    loading.value = false;
  }
}

async function runSelected() {
  if (selected.value.length === 0) return;
  running.value = true;
  error.value = null;
  try {
    const report = await invoke<PostInstallRunReport>(
      "run_post_install_scripts",
      {
        gameId: props.gameId,
        scriptIds: selected.value,
      },
    );
    const failures = report.results.filter((result) => !result.success);
    selected.value = [];
    await refresh();
    if (failures.length > 0) {
      error.value = failures
        .map(
          (result) => `${result.scriptId}: ${result.error ?? "Unknown error"}`,
        )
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
