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

    <section class="space-y-4 p-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md">
      <div>
        <h2 class="text-sm font-semibold text-zinc-100">
          {{ $t("library.admin.redistributables.importTitle") }}
        </h2>
        <p class="mt-1 text-sm text-zinc-400">
          {{ $t("library.admin.redistributables.importDescription") }}
        </p>
      </div>
      <form
        class="flex flex-col gap-3 sm:flex-row"
        @submit.prevent="loadTemplate"
      >
        <input
          v-model="templateUrl"
          type="url"
          required
          class="block flex-1 rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
          :placeholder="$t('library.admin.redistributables.importPlaceholder')"
        />
        <button
          type="submit"
          :disabled="templateLoading"
          class="rounded-md bg-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-600 disabled:opacity-50"
        >
          {{
            templateLoading
              ? $t("loading")
              : $t("library.admin.redistributables.loadTemplate")
          }}
        </button>
      </form>
      <p class="text-xs text-amber-300">
        {{ $t("library.admin.redistributables.importTrustWarning") }}
      </p>
      <p v-if="templateError" class="text-sm text-red-400">
        {{ templateError }}
      </p>

      <div
        v-if="pendingTemplate"
        class="space-y-3 rounded-md bg-zinc-900 p-3 ring-1 ring-zinc-700"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <h3 class="text-sm font-semibold text-zinc-100">
              {{ pendingTemplate.template.name }}
              <span class="font-normal text-zinc-400">
                {{ pendingTemplate.template.version }}
              </span>
            </h3>
            <p class="mt-1 text-xs text-zinc-400">
              {{ pendingTemplate.template.publisher }}
              {{ $t("library.admin.redistributables.separator") }}
              {{
                $t("library.admin.redistributables.platformCount", {
                  count: pendingTemplate.template.platforms.length,
                })
              }}
            </p>
          </div>
          <button
            type="button"
            :disabled="templateLoading"
            class="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            @click="importTemplate"
          >
            {{
              templateLoading
                ? $t("loading")
                : $t("library.admin.redistributables.importTemplate")
            }}
          </button>
        </div>
        <p
          v-if="pendingTemplate.template.notes"
          class="max-h-48 overflow-y-auto whitespace-pre-wrap rounded bg-zinc-950 p-3 text-xs text-zinc-300"
        >
          {{ pendingTemplate.template.notes }}
        </p>
        <a
          :href="pendingTemplate.sourceUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="text-xs text-blue-400 hover:text-blue-300"
        >
          {{ $t("library.admin.redistributables.viewSource") }}
        </a>
      </div>
    </section>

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
        class="flex items-center justify-between gap-3 py-4 px-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md"
      >
        <div class="flex flex-col gap-y-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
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
            <span
              v-if="redist.templateId"
              class="inline-flex items-center rounded-full bg-emerald-900 px-2 py-0.5 text-xs font-medium text-emerald-100"
            >
              {{ $t("library.admin.redistributables.imported") }}
            </span>
          </div>
          <div
            class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400"
          >
            <span v-if="redist.publisher">{{ redist.publisher }}</span>
            <span class="flex flex-wrap items-center gap-x-1 gap-y-1">
              <template v-for="p in redist.platforms" :key="p.id">
                <span
                  class="inline-flex items-center rounded-full bg-zinc-800 px-1.5 py-0.5 text-xs"
                >
                  {{ p.platform
                  }}<span
                    v-if="p.hostPlatform && p.hostPlatform !== p.platform"
                  >
                    {{ $t("library.admin.redistributables.hostSeparator") }}
                    {{ p.hostPlatform }}</span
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
        <div class="flex flex-wrap items-center justify-end gap-2">
          <button
            v-if="redist.templateId && redist.templateUrl"
            type="button"
            :disabled="syncingId === redist.id"
            class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm font-semibold text-zinc-100 shadow-sm hover:bg-zinc-700 disabled:opacity-50"
            @click="() => syncTemplate(redist)"
          >
            {{
              syncingId === redist.id
                ? $t("loading")
                : $t("library.admin.redistributables.sync")
            }}
          </button>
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

interface CommunityTemplate {
  schemaVersion: number;
  id: string;
  name: string;
  version: string;
  publisher: string;
  description: string;
  category: string;
  notes?: string;
  platforms: Array<{
    platform: string;
    hostPlatform?: string;
  }>;
}

interface PendingTemplate {
  sourceUrl: string;
  template: CommunityTemplate;
}

interface RedistributableListItem {
  id: string;
  name: string;
  description: string;
  version: string;
  publisher: string;
  category: string;
  templateId: string | null;
  templateUrl: string | null;
  platforms: Array<{
    id: string;
    platform: string;
    hostPlatform: string | null;
    sourceType: string;
  }>;
  _count?: { games: number };
}

const { t } = useI18n();
const redistributables = ref<Array<SerializeObject<RedistributableListItem>>>(
  await $headwaterFetch("/api/v1/admin/redistributables"),
);
const templateUrl = ref("");
const pendingTemplate = ref<PendingTemplate | null>(null);
const templateLoading = ref(false);
const syncingId = ref<string | null>(null);
const templateError = ref<string | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function fetchTemplate(sourceUrl: string): Promise<CommunityTemplate> {
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    throw new Error(t("library.admin.redistributables.invalidSourceUrl"));
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error(t("library.admin.redistributables.invalidSourceUrl"));
  }
  return $fetch<CommunityTemplate>(url.href, { timeout: 10000 });
}

async function refreshRedistributables() {
  redistributables.value = await $headwaterFetch(
    "/api/v1/admin/redistributables",
  );
}

async function loadTemplate() {
  templateLoading.value = true;
  templateError.value = null;
  pendingTemplate.value = null;
  try {
    const template = await fetchTemplate(templateUrl.value);
    pendingTemplate.value = { sourceUrl: templateUrl.value, template };
  } catch (error) {
    templateError.value = errorMessage(error);
  } finally {
    templateLoading.value = false;
  }
}

async function importTemplate() {
  if (!pendingTemplate.value) return;
  templateLoading.value = true;
  templateError.value = null;
  try {
    await $headwaterFetch("/api/v1/admin/redistributables/import", {
      method: "POST",
      body: pendingTemplate.value,
    });
    pendingTemplate.value = null;
    await refreshRedistributables();
  } catch (error) {
    templateError.value = errorMessage(error);
  } finally {
    templateLoading.value = false;
  }
}

async function syncTemplate(redist: SerializeObject<RedistributableListItem>) {
  if (!redist.templateUrl) return;
  syncingId.value = redist.id;
  templateError.value = null;
  try {
    const template = await fetchTemplate(redist.templateUrl);
    await $headwaterFetch(`/api/v1/admin/redistributables/${redist.id}/sync`, {
      method: "POST",
      body: { sourceUrl: redist.templateUrl, template },
    });
    await refreshRedistributables();
  } catch (error) {
    templateError.value = errorMessage(error);
  } finally {
    syncingId.value = null;
  }
}

async function deleteRedistributable(id: string) {
  await $headwaterFetch(`/api/v1/admin/redistributables/${id}`, {
    method: "DELETE",
    failTitle: "Failed to delete redistributable",
  });
  redistributables.value = redistributables.value.filter((r) => r.id !== id);
}
</script>
