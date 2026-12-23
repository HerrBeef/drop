<template>
  <div>
    <div class="mx-auto max-w-2xl lg:mx-0">
      <h2
        class="mt-2 text-xl font-semibold tracking-tight text-zinc-100 sm:text-3xl"
      >
        {{ $t("account.audit.title") }}
      </h2>
      <p
        class="mt-2 text-pretty text-sm font-medium text-zinc-400 sm:text-md/8"
      >
        {{ $t("account.audit.subheader") }}
      </p>
    </div>

    <div
      class="mt-8 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-sm"
    >
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-zinc-800">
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
                {{ $t("audit.table.status") }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-zinc-800">
            <tr
              v-for="entry in entries"
              :key="entry.id"
              class="transition-colors duration-150 hover:bg-zinc-800/50"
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
              <td colspan="4" class="py-8 text-center text-sm text-zinc-400">
                {{ $t("audit.table.empty") }}
              </td>
            </tr>
          </tbody>
        </table>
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
  createdAt: string;
};

type AuditResponse = {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

const entries = ref<AuditEntry[]>([]);
const loading = ref(true);
const page = ref(1);
const totalPages = ref(1);
const total = ref(0);

async function fetchEntries(targetPage: number) {
  loading.value = true;
  try {
    const res = await $headwaterFetch<AuditResponse>(
      `/api/v1/user/audit?page=${targetPage}&pageSize=50`,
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
