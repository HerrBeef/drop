<template>
  <div class="mx-auto flex w-full max-w-5xl flex-col gap-y-6">
    <div>
      <h1 class="text-2xl font-bold font-display text-zinc-100">
        {{ $t("library.statistics.title") }}
      </h1>
      <p class="mt-2 text-zinc-400">
        {{ $t("library.statistics.description") }}
      </p>
    </div>

    <div class="rounded-lg border border-zinc-800 bg-zinc-800/50 p-6">
      <p class="text-sm font-medium uppercase text-zinc-400">
        {{ $t("library.statistics.totalPlaytime") }}
      </p>
      <p class="mt-2 text-4xl font-bold text-zinc-100">
        {{ formatPlaytimeHours(statistics.totalSeconds) }}
        <span class="text-lg font-normal text-zinc-400">
          {{ $t("library.statistics.hours") }}
        </span>
      </p>
    </div>

    <div
      v-if="statistics.games.length > 0"
      class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
    >
      <table class="min-w-full divide-y divide-zinc-700">
        <thead class="bg-zinc-800/50">
          <tr>
            <th
              class="px-6 py-3 text-left text-sm font-semibold text-zinc-100"
              scope="col"
            >
              {{ $t("library.statistics.game") }}
            </th>
            <th
              class="px-6 py-3 text-right text-sm font-semibold text-zinc-100"
              scope="col"
            >
              {{ $t("library.statistics.hours") }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-zinc-800">
          <tr v-for="game in statistics.games" :key="game.id">
            <td class="px-6 py-4">
              <NuxtLink
                :to="`/library/game/${game.id}`"
                class="flex items-center gap-x-3 text-zinc-100 hover:text-blue-400"
              >
                <img
                  :src="useObject(game.iconObjectId)"
                  class="size-8 rounded object-cover"
                  alt=""
                />
                <span>{{ game.name }}</span>
              </NuxtLink>
            </td>
            <td class="px-6 py-4 text-right tabular-nums text-zinc-300">
              {{ formatPlaytimeHours(game.seconds) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p
      v-else
      class="rounded-lg border border-dashed border-zinc-700 p-8 text-center text-zinc-400"
    >
      {{ $t("library.statistics.empty") }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { formatPlaytimeHours } from "~/composables/playtime";
import type { UserPlaytimeStatistics } from "~/server/api/v1/user/playtime/index.get";

const statistics = await $headwaterFetch<UserPlaytimeStatistics>(
  "/api/v1/user/playtime",
);

useHead({
  title: $t("library.statistics.title"),
});
</script>
