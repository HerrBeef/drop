<template>
  <div class="space-y-6">
    <div class="sm:flex sm:items-center">
      <div class="sm:flex-auto">
        <h1 class="text-base font-semibold text-zinc-100">
          {{ $t("library.admin.redistributables.title") }}
        </h1>
        <p class="mt-2 text-sm text-zinc-400">
          {{ $t("library.admin.redistributables.description") }}
        </p>
      </div>
      <div class="mt-4 lg:ml-16 sm:mt-0 sm:flex-none">
        <NuxtLink
          to="/admin/redistributables/new"
          class="block rounded-md bg-blue-600 px-3 py-2 text-center text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:bg-blue-500 hover:scale-105 hover:shadow-lg hover:shadow-blue-500/25 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          {{ $t("library.admin.redistributables.create") }}
        </NuxtLink>
      </div>
    </div>

    <div
      v-if="redistributables.length === 0"
      class="text-zinc-400 text-center py-12"
    >
      {{ $t("library.admin.redistributables.empty") }}
    </div>

    <div v-else class="space-y-3">
      <div
        v-for="redist in redistributables"
        :key="redist.id"
        class="flex items-center justify-between py-4 px-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md"
      >
        <div class="flex flex-col gap-y-1">
          <div class="flex items-center gap-x-3">
            <span class="text-sm font-semibold text-zinc-100">
              {{ redist.name }}
            </span>
            <span
              v-if="redist.version"
              class="inline-flex items-center rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-medium text-zinc-300"
            >
              {{ redist.version }}
            </span>
            <span
              class="inline-flex items-center rounded-full bg-blue-900 px-2 py-0.5 text-xs font-medium text-blue-100"
            >
              {{ redist.category }}
            </span>
          </div>
          <div class="flex items-center gap-x-3 text-xs text-zinc-400">
            <span v-if="redist.publisher">{{ redist.publisher }}</span>
            <span class="flex items-center gap-x-1">
              <template v-for="p in redist.platforms" :key="p.id">
                <span
                  class="inline-flex items-center rounded-full bg-zinc-800 px-1.5 py-0.5 text-xs"
                >
                  {{ p.platform
                  }}<span
                    v-if="p.hostPlatform && p.hostPlatform !== p.platform"
                  >
                    → {{ p.hostPlatform }}</span
                  >
                </span>
              </template>
            </span>
            <span>
              {{
                $t("library.admin.redistributables.usedByGames", {
                  count: redist._count?.games ?? 0,
                })
              }}
            </span>
          </div>
        </div>
        <div class="flex items-center gap-x-2">
          <NuxtLink
            :to="`/admin/redistributables/${redist.id}`"
            class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm font-semibold text-zinc-100 shadow-sm hover:bg-zinc-700"
          >
            {{ $t("common.edit") }}
          </NuxtLink>
          <button
            type="button"
            class="rounded-md bg-red-900/50 px-3 py-1.5 text-sm font-semibold text-red-300 shadow-sm hover:bg-red-900"
            @click="() => deleteRedistributable(redist.id)"
          >
            {{ $t("common.delete") }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { SerializeObject } from "nitropack";

definePageMeta({
  layout: "admin",
});

interface RedistributableListItem {
  id: string;
  name: string;
  description: string;
  version: string;
  publisher: string;
  category: string;
  platforms: Array<{
    id: string;
    platform: string;
    hostPlatform: string | null;
    sourceType: string;
  }>;
  _count?: { games: number };
}

const redistributables = ref<Array<SerializeObject<RedistributableListItem>>>(
  await $headwaterFetch("/api/v1/admin/redistributables"),
);

async function deleteRedistributable(id: string) {
  await $headwaterFetch(`/api/v1/admin/redistributables/${id}`, {
    method: "DELETE",
    failTitle: "Failed to delete redistributable",
  });
  redistributables.value = redistributables.value.filter((r) => r.id !== id);
}
</script>
