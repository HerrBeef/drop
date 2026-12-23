<template>
  <div>
    <div class="sm:flex sm:items-center">
      <div class="sm:flex-auto">
        <h1 class="text-base font-semibold text-zinc-100">
          {{ $t("audit.admin.title") }}
        </h1>
        <p class="mt-2 text-sm text-zinc-400">
          {{ $t("audit.admin.description") }}
        </p>
      </div>
    </div>

    <!-- Filters -->
    <div class="mt-6 flex flex-wrap gap-4">
      <div>
        <label
          for="filter-event"
          class="block text-sm font-medium text-zinc-400"
          >{{ $t("audit.filter.eventName") }}</label
        >
        <input
          id="filter-event"
          v-model="filterEventName"
          type="text"
          :placeholder="$t('audit.filter.eventNamePlaceholder')"
          class="mt-1 block w-48 rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-500 focus:outline-2 focus:outline-blue-600"
          @input="debouncedFetch"
        />
      </div>
      <div>
        <label
          for="filter-success"
          class="block text-sm font-medium text-zinc-400"
          >{{ $t("audit.filter.success") }}</label
        >
        <select
          id="filter-success"
          v-model="filterSuccess"
          class="mt-1 block w-36 rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline-1 -outline-offset-1 outline-zinc-700 focus:outline-2 focus:outline-blue-600"
          @change="fetchEntries(1)"
        >
          <option value="">{{ $t("audit.filter.all") }}</option>
          <option value="true">{{ $t("audit.filter.successOnly") }}</option>
          <option value="false">{{ $t("audit.filter.failuresOnly") }}</option>
        </select>
      </div>
    </div>

    <!-- Audit Table -->
    <div class="mt-6 flow-root">
      <div class="-mx-4 -my-2 overflow-x-auto sm:-mx-6 lg:-mx-8">
        <div class="inline-block min-w-full py-2 align-middle sm:px-6 lg:px-8">
          <div
            class="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 shadow"
          >
            <table class="min-w-full divide-y divide-zinc-700">
              <thead>
                <tr class="bg-zinc-800/50">
                  <th
                    scope="col"
                    class="py-3.5 pl-4 pr-3 text-left text-sm font-semibold text-zinc-100 sm:pl-6"
                  >
                    {{ $t("audit.table.timestamp") }}
                  </th>
                  <th
                    scope="col"
                    class="px-3 py-3.5 text-left text-sm font-semibold text-zinc-100"
                  >
                    {{ $t("audit.table.event") }}
                  </th>
                  <th
                    scope="col"
                    class="px-3 py-3.5 text-left text-sm font-semibold text-zinc-100"
                  >
                    {{ $t("audit.table.description") }}
                  </th>
                  <th
                    scope="col"
                    class="px-3 py-3.5 text-left text-sm font-semibold text-zinc-100"
                  >
                    {{ $t("audit.table.user") }}
                  </th>
                  <th
                    scope="col"
                    class="px-3 py-3.5 text-left text-sm font-semibold text-zinc-100"
                  >
                    {{ $t("audit.table.status") }}
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-zinc-700">
                <tr
                  v-for="entry in entries"
                  :key="entry.id"
                  class="hover:bg-zinc-800/50 transition-colors duration-150"
                >
                  <td
                    class="whitespace-nowrap py-4 pl-4 pr-3 text-sm text-zinc-400 sm:pl-6"
                  >
                    <RelativeTime :date="entry.createdAt" />
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm">
                    <span
                      class="inline-flex items-center rounded-md bg-zinc-400/10 px-2 py-1 text-xs font-medium text-zinc-300 ring-1 ring-inset ring-zinc-400/20 font-mono"
                    >
                      {{ entry.eventName }}
                    </span>
                  </td>
                  <td class="px-3 py-4 text-sm text-zinc-400 max-w-md truncate">
                    {{ entry.description }}
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm text-zinc-400">
                    {{ entry.user?.username ?? $t("audit.table.system") }}
                  </td>
                  <td class="whitespace-nowrap px-3 py-4 text-sm">
                    <span
                      :class="[
                        entry.success
                          ? 'bg-green-400/10 text-green-400 ring-green-400/20'
                          : 'bg-red-400/10 text-red-400 ring-red-400/20',
                        'inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset',
                      ]"
                    >
                      {{
                        entry.success
                          ? $t("audit.table.success")
                          : $t("audit.table.failed")
                      }}
                    </span>
                  </td>
                </tr>
                <tr v-if="entries.length === 0 && !loading">
                  <td
                    colspan="5"
                    class="py-8 text-center text-sm text-zinc-400"
                  >
                    {{ $t("audit.table.empty") }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- Pagination -->
    <div v-if="totalPages > 1" class="mt-4 flex items-center justify-between">
      <p class="text-sm text-zinc-400">
        {{ $t("audit.pagination.page", [page, totalPages, total]) }}
      </p>
      <div class="flex gap-2">
        <button
          :disabled="page <= 1"
          class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-40 hover:bg-zinc-700"
          @click="fetchEntries(page - 1)"
        >
          {{ $t("audit.pagination.previous") }}
        </button>
        <button
          :disabled="page >= totalPages"
          class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 disabled:opacity-40 hover:bg-zinc-700"
          @click="fetchEntries(page + 1)"
        >
          {{ $t("audit.pagination.next") }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
type AuditEntry = {
  id: string;
  eventName: string;
  description: string;
  success: boolean;
  ipAddress?: string;
  createdAt: string;
  user?: { id: string; username: string; displayName: string } | null;
};

type AuditResponse = {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

definePageMeta({ layout: "admin" });

const entries = ref<AuditEntry[]>([]);
const loading = ref(true);
const page = ref(1);
const totalPages = ref(1);
const total = ref(0);
const filterEventName = ref("");
const filterSuccess = ref("");

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
function debouncedFetch() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => fetchEntries(1), 300);
}

async function fetchEntries(targetPage: number) {
  loading.value = true;
  try {
    const params = new URLSearchParams({
      page: String(targetPage),
      pageSize: "50",
    });
    if (filterEventName.value) params.set("eventName", filterEventName.value);
    if (filterSuccess.value) params.set("success", filterSuccess.value);

    const res = await $headwaterFetch<AuditResponse>(
      `/api/v1/admin/audit?${params.toString()}`,
    );
    entries.value = res.entries;
    page.value = res.page;
    totalPages.value = res.totalPages;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

await fetchEntries(1);
</script>
