<template>
  <div class="border-b border-zinc-700 py-5">
    <h3 class="text-base font-semibold font-display leading-6 text-zinc-100">
      Redistributables
    </h3>
  </div>

  <div class="mt-5 max-w-2xl">
    <h4 class="text-base font-display font-semibold text-zinc-100">
      Installation behavior
    </h4>
    <p class="mt-1 text-sm text-zinc-400">
      Choose how Headwater handles runtime packages and other redistributables
      required by games.
    </p>

    <fieldset class="mt-6">
      <legend class="sr-only">Redistributable installation behavior</legend>
      <div class="space-y-3">
        <label
          v-for="option in behaviorOptions"
          :key="option.value"
          :class="[
            'flex cursor-pointer items-start gap-x-3 rounded-md p-4 outline outline-1 transition-colors',
            behavior === option.value
              ? 'bg-blue-600/10 outline-blue-600/50'
              : 'bg-zinc-900 outline-zinc-700 hover:outline-zinc-500',
          ]"
        >
          <input
            v-model="behavior"
            type="radio"
            name="redistributable-behavior"
            :value="option.value"
            class="mt-1 size-4 shrink-0 border-zinc-600 bg-zinc-800 text-blue-600 focus:ring-blue-600"
          />
          <span>
            <span class="block text-sm font-medium text-zinc-100">
              {{ option.label }}
            </span>
            <span class="mt-1 block text-sm text-zinc-400">
              {{ option.description }}
            </span>
          </span>
        </label>
      </div>
    </fieldset>

    <h4
      class="mt-8 text-base font-display font-semibold leading-6 text-zinc-100"
    >
      Post-install scripts
    </h4>
    <p class="mt-1 text-sm text-zinc-400">
      Choose how Headwater handles game-specific commands that run after
      installation.
    </p>

    <fieldset class="mt-6">
      <legend class="sr-only">Post-install script behavior</legend>
      <div class="space-y-3">
        <label
          v-for="option in postInstallOptions"
          :key="option.value"
          class="flex cursor-pointer items-start gap-x-3 rounded-md p-4 outline outline-1 transition-colors"
          :class="
            postInstallBehavior === option.value
              ? 'bg-blue-600/10 outline-blue-600/50'
              : 'bg-zinc-900 outline-zinc-700 hover:outline-zinc-500'
          "
        >
          <input
            v-model="postInstallBehavior"
            type="radio"
            name="post-install-behavior"
            :value="option.value"
            class="mt-1 size-4 shrink-0 border-zinc-600 bg-zinc-800 text-blue-600 focus:ring-blue-600"
          />
          <span>
            <span class="block text-sm font-medium text-zinc-100">
              {{ option.label }}
            </span>
            <span class="mt-1 block text-sm text-zinc-400">
              {{ option.description }}
            </span>
          </span>
        </label>
      </div>
    </fieldset>

    <div
      class="mt-5 rounded-md bg-amber-500/10 p-4 outline outline-1 outline-amber-500/25"
    >
      <p class="text-sm text-amber-200">
        Automatic installation runs redistributable installers and post-install
        commands with your user's permissions. Only choose Auto for sources you
        trust.
      </p>
    </div>

    <div
      v-if="error"
      role="alert"
      class="mt-5 rounded-md bg-red-500/10 p-4 text-sm text-red-200 outline outline-1 outline-red-500/25"
    >
      {{ error }}
    </div>

    <div class="mt-6">
      <button
        type="button"
        :disabled="saveState.loading"
        :class="[
          'inline-flex items-center rounded-md px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          saveState.success
            ? 'bg-green-600 hover:bg-green-500 focus-visible:outline-green-600'
            : 'bg-blue-600 hover:bg-blue-500 focus-visible:outline-blue-600',
        ]"
        @click="saveSettings"
      >
        {{
          saveState.loading
            ? "Saving..."
            : saveState.success
              ? "Saved"
              : "Save Changes"
        }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { invoke } from "@tauri-apps/api/core";
import {
  type PostInstallBehavior,
  type RedistributableBehavior,
  type Settings,
} from "~/types";

const settings = await invoke<Settings>("fetch_settings");
const behavior = ref<RedistributableBehavior>(
  settings.redistributableBehavior ?? "ask",
);
const postInstallBehavior = ref<PostInstallBehavior>(
  settings.postInstallBehavior ?? "ask",
);

const behaviorOptions: Array<{
  value: RedistributableBehavior;
  label: string;
  description: string;
}> = [
  {
    value: "auto",
    label: "Auto",
    description:
      "Download and install missing redistributables automatically. Installers run with your user's permissions.",
  },
  {
    value: "ask",
    label: "Ask",
    description:
      "Require manual attention for missing redistributables instead of installing them automatically.",
  },
  {
    value: "never",
    label: "Never",
    description:
      "Skip missing redistributables. Games that require them may not launch.",
  },
];

const postInstallOptions: Array<{
  value: PostInstallBehavior;
  label: string;
  description: string;
}> = [
  {
    value: "auto",
    label: "Auto",
    description:
      "Run pending post-install commands automatically with your user's permissions.",
  },
  {
    value: "ask",
    label: "Ask",
    description:
      "Show the exact command and fingerprint for approval before running each script.",
  },
  {
    value: "never",
    label: "Never",
    description:
      "Do not run post-install commands automatically. Required scripts remain pending.",
  },
];

const saveState = reactive({
  loading: false,
  success: false,
});
const error = ref<string | null>(null);

async function saveSettings() {
  saveState.loading = true;
  saveState.success = false;
  error.value = null;

  try {
    await invoke("update_settings", {
      newSettings: {
        redistributableBehavior: behavior.value,
        postInstallBehavior: postInstallBehavior.value,
      },
    });
    saveState.success = true;
    setTimeout(() => {
      saveState.success = false;
    }, 2000);
  } catch (e) {
    error.value = `Failed to save settings: ${String(e)}`;
  } finally {
    saveState.loading = false;
  }
}
</script>
