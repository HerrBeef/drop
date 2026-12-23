<template>
  <div class="flex flex-col gap-y-6">
    <div>
      <h1 class="text-2xl font-semibold text-zinc-100">
        {{ $t("playtime.admin.title") }}
      </h1>
      <p class="mt-2 text-zinc-400">
        {{ $t("playtime.admin.description") }}
      </p>
    </div>

    <div class="rounded-lg border border-zinc-800 bg-zinc-800/50 p-6">
      <p class="text-sm font-medium uppercase text-zinc-400">
        {{ $t("playtime.admin.totalPlaytime") }}
      </p>
      <p class="mt-2 text-4xl font-bold text-zinc-100">
        {{ formatPlaytimeHours(totalSeconds) }}
        <span class="text-lg font-normal text-zinc-400">
          {{ $t("playtime.admin.hours") }}
        </span>
      </p>
    </div>

    <div class="flex flex-col gap-y-3">
      <details
        v-for="game in games"
        :key="game.id"
        class="group overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
      >
        <summary
          class="flex cursor-pointer list-none items-center gap-x-4 p-4 hover:bg-zinc-800/50"
        >
          <img
            :src="useObject(game.iconObjectId)"
            class="size-10 rounded object-cover"
            alt=""
          />
          <span class="grow font-semibold text-zinc-100">{{ game.name }}</span>
          <span class="tabular-nums text-zinc-300">
            {{ formatPlaytimeHours(game.totalSeconds) }}
            {{ $t("playtime.admin.hours") }}
          </span>
          <ChevronDownIcon
            class="size-5 text-zinc-400 transition-transform group-open:rotate-180"
          />
        </summary>

        <div class="border-t border-zinc-800">
          <table
            v-if="game.players.length > 0"
            class="min-w-full divide-y divide-zinc-800"
          >
            <thead class="bg-zinc-800/30">
              <tr>
                <th
                  class="px-6 py-3 text-left text-xs font-semibold uppercase text-zinc-400"
                  scope="col"
                >
                  {{ $t("playtime.admin.player") }}
                </th>
                <th
                  class="px-6 py-3 text-left text-xs font-semibold uppercase text-zinc-400"
                  scope="col"
                >
                  {{ $t("playtime.admin.username") }}
                </th>
                <th
                  class="px-6 py-3 text-right text-xs font-semibold uppercase text-zinc-400"
                  scope="col"
                >
                  {{ $t("playtime.admin.hours") }}
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-zinc-800">
              <tr v-for="player in game.players" :key="player.id">
                <td class="px-6 py-3 text-sm text-zinc-100">
                  {{ player.displayName }}
                </td>
                <td class="px-6 py-3 text-sm text-zinc-400">
                  {{ player.username }}
                </td>
                <td
                  class="px-6 py-3 text-right text-sm tabular-nums text-zinc-300"
                >
                  {{ formatPlaytimeHours(player.seconds) }}
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="p-6 text-sm text-zinc-500">
            {{ $t("playtime.admin.noPlayers") }}
          </p>
        </div>
      </details>
    </div>

    <p
      v-if="games.length === 0"
      class="rounded-lg border border-dashed border-zinc-700 p-8 text-center text-zinc-400"
    >
      {{ $t("playtime.admin.empty") }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { ChevronDownIcon } from "@heroicons/vue/24/outline";
import { formatPlaytimeHours } from "~/composables/playtime";
import type { AdminPlaytimeGame } from "~/server/api/v1/admin/playtime/index.get";

definePageMeta({
  layout: "admin",
});

const games = await $headwaterFetch<AdminPlaytimeGame[]>(
  "/api/v1/admin/playtime",
);
const totalSeconds = computed(() =>
  games.reduce((total, game) => total + game.totalSeconds, 0),
);

useHead({
  title: $t("playtime.admin.title"),
});
</script>
