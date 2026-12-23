<template>
  <div>
    <label for="launch" class="block text-sm/6 font-medium text-zinc-100"
      >Launch string template</label
    >
    <div class="mt-2">
      <input
        type="text"
        name="launch"
        id="launch"
        class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline-1 -outline-offset-1 outline-zinc-800 placeholder:text-zinc-400 focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
        placeholder="{}"
        aria-describedby="launch-description"
        v-model="model.launchTemplate"
      />
    </div>
    <p class="mt-2 text-sm text-zinc-400" id="launch-description">
      Override the launch string. Passed to system's default shell, and replaces
      "{}" with the command to start the game.
      <span class="font-semibold text-zinc-200"
        >Leaving it blank will cause the game not to start.</span
      >
    </p>

    <div class="mt-4 flex items-start gap-x-3">
      <div class="flex h-6 items-center">
        <input
          id="manual-launch-executable"
          name="manual-launch-executable"
          type="checkbox"
          class="size-4 rounded border-zinc-600 bg-zinc-800 text-blue-600 focus:ring-blue-600"
          v-model="model.manualLaunchExecutable"
        />
      </div>
      <div class="text-sm/6">
        <label
          for="manual-launch-executable"
          class="font-medium text-zinc-100"
          >Manually choose executable at launch</label
        >
        <p class="text-zinc-400">
          Show a file picker every time this game starts, allowing you to
          choose any executable from the game folder instead of the configured
          one.
        </p>
      </div>
    </div>

    <ProtonSelector v-model="model" v-if="$props.protonEnabled" />
    <HandlerSelector v-model="model" :game-id="$props.gameId" />
  </div>
</template>

<script setup lang="ts">
import type { GameVersion } from "~/types";
import ProtonSelector from "./ProtonSelector.vue";
import HandlerSelector from "./HandlerSelector.vue";

const model = defineModel<GameVersion["userConfiguration"]>({ required: true });

const props = defineProps<{
  protonEnabled: boolean;
  gameId: string;
}>();
</script>
