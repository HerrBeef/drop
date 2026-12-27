<template>
  <div class="space-y-4">
    <div class="sm:flex sm:items-center">
      <div class="sm:flex-auto">
        <h1 class="text-base font-semibold text-zinc-100">
          {{ $t("saves.admin.title") }}
        </h1>
        <p class="mt-2 text-sm text-zinc-400">
          {{ $t("saves.admin.subheader") }}
        </p>
      </div>
    </div>

    <!-- Filter tabs -->
    <div class="flex gap-2 border-b border-zinc-800 pb-3">
      <button
        v-for="filter in filters"
        :key="filter.value"
        :class="[
          activeFilter === filter.value
            ? 'bg-zinc-800 text-zinc-100'
            : 'text-zinc-400 hover:text-zinc-200',
          'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
        ]"
        @click="() => (activeFilter = filter.value)"
      >
        {{ filter.label }}
        <span class="ml-1 text-xs text-zinc-500">
          ({{ filterCount(filter.value) }})
        </span>
      </button>
    </div>

    <!-- Message -->
    <div
      v-if="message"
      class="rounded-md p-3 text-sm"
      :class="
        messageError
          ? 'bg-red-600/10 text-red-400'
          : 'bg-green-600/10 text-green-400'
      "
    >
      {{ message }}
    </div>

    <!-- Scripts list -->
    <div v-if="loading" class="text-center py-8 text-zinc-500">Loading...</div>
    <div
      v-else-if="filteredScripts.length === 0"
      class="text-center py-8 text-zinc-500"
    >
      {{ $t("saves.admin.noScripts") }}
    </div>
    <div v-else class="space-y-4">
      <div
        v-for="script in filteredScripts"
        :key="script.slug"
        class="rounded-lg bg-zinc-900 border border-zinc-800 p-4"
      >
        <div class="flex items-start justify-between gap-4">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="font-medium text-zinc-100">{{ script.slug }}</h3>
              <span
                class="text-xs px-2 py-0.5 rounded-full"
                :class="typeClass(script.type)"
              >
                {{ script.type }}
              </span>
              <span
                class="text-xs px-2 py-0.5 rounded-full"
                :class="statusClass(script.verification.status)"
              >
                {{ statusLabel(script.verification.status) }}
              </span>
            </div>
            <p class="text-sm text-zinc-400 mt-1">
              {{ renderStars(script.averageRating) }}
              {{ script.averageRating.toFixed(1) }}
              ({{ script.totalRatings }} {{ $t("saves.admin.ratings") }})
            </p>
            <p
              v-if="script.verification.notes"
              class="text-sm text-zinc-500 mt-1 italic"
            >
              {{ script.verification.notes }}
            </p>
          </div>
          <button
            class="text-sm text-blue-400 hover:text-blue-300 flex-shrink-0"
            @click="() => toggleScript(script.slug)"
          >
            {{
              expandedSlug === script.slug
                ? $t("saves.admin.hideScript")
                : $t("saves.admin.viewScript")
            }}
          </button>
        </div>

        <!-- Expanded detail -->
        <div
          v-if="expandedSlug === script.slug"
          class="mt-4 border-t border-zinc-800 pt-4 space-y-4"
        >
          <!-- Script content -->
          <div v-if="scriptContents[script.slug]" class="space-y-2">
            <p class="text-sm font-medium text-zinc-300">Script Content</p>
            <pre
              class="rounded-lg bg-zinc-950 p-3 text-xs text-zinc-300 overflow-x-auto max-h-48 overflow-y-auto"
              >{{ scriptContents[script.slug] }}</pre
            >
          </div>

          <!-- Ratings -->
          <div v-if="script.ratings.length > 0" class="space-y-2">
            <p class="text-sm font-medium text-zinc-300">Ratings</p>
            <div
              v-for="(rating, idx) in script.ratings"
              :key="idx"
              class="rounded-lg bg-zinc-800/50 p-3"
            >
              <div class="flex items-center justify-between">
                <span class="text-sm text-zinc-200">
                  {{ rating.user.displayName }}
                </span>
                <span class="text-sm text-yellow-400">
                  {{ renderStars(rating.rating) }}
                </span>
              </div>
              <p v-if="rating.comment" class="text-sm text-zinc-400 mt-1">
                {{ rating.comment }}
              </p>
            </div>
          </div>

          <!-- Verification actions -->
          <div class="space-y-3">
            <p class="text-sm font-medium text-zinc-300">Verification</p>
            <textarea
              v-model="notesMap[script.slug]"
              :placeholder="$t('saves.admin.notesPlaceholder')"
              rows="2"
              class="w-full rounded-md bg-zinc-800 border-zinc-700 text-sm text-zinc-100 placeholder-zinc-500 px-3 py-2"
            />
            <div class="flex gap-2">
              <button
                :disabled="saving === script.slug"
                class="rounded-md bg-green-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-500 disabled:opacity-50"
                @click="() => verifyScript(script.slug, 'VERIFIED')"
              >
                {{ $t("saves.admin.verify") }}
              </button>
              <button
                :disabled="saving === script.slug"
                class="rounded-md bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-50"
                @click="() => verifyScript(script.slug, 'NEEDS_WORK')"
              >
                {{ $t("saves.admin.needsWorkAction") }}
              </button>
              <button
                :disabled="saving === script.slug"
                class="rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                @click="() => verifyScript(script.slug, 'REJECTED')"
              >
                {{ $t("saves.admin.reject") }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Audit Log Section -->
    <div class="border-t border-zinc-800 pt-6 mt-6">
      <button
        class="flex items-center gap-2 text-sm font-medium text-zinc-300 hover:text-zinc-100"
        @click="() => (showAuditLog = !showAuditLog)"
      >
        <span>{{ showAuditLog ? "▼" : "▶" }}</span>
        Verification Audit Log
      </button>

      <div v-if="showAuditLog" class="mt-4 space-y-3">
        <div v-if="auditLoading" class="text-center py-4 text-zinc-500">
          Loading audit log...
        </div>
        <div
          v-else-if="auditEntries.length === 0"
          class="text-center py-4 text-zinc-500"
        >
          No verification actions recorded yet
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="entry in auditEntries"
            :key="entry.id"
            class="rounded-lg bg-zinc-800/50 p-3 text-sm"
          >
            <div class="flex items-center justify-between">
              <span class="text-zinc-200">{{ entry.description }}</span>
              <span class="text-xs text-zinc-500">
                {{ formatAuditDate(entry.createdAt) }}
              </span>
            </div>
            <div class="flex items-center gap-2 mt-1">
              <span class="text-xs text-zinc-500">
                by {{ auditUserName(entry) }}
              </span>
              <span
                class="text-xs px-1.5 py-0.5 rounded"
                :class="
                  entry.success
                    ? 'bg-green-900/50 text-green-400'
                    : 'bg-red-900/50 text-red-400'
                "
              >
                {{ entry.success ? "success" : "failed" }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: "admin" });

interface ScriptRatingEntry {
  scriptSlug: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  user: { username: string; displayName: string };
}

interface ScriptVerification {
  status: string;
  notes: string | null;
  updatedAt: string | null;
  verifier: { username: string; displayName: string } | null;
}

interface AdminScriptEntry {
  name: string;
  slug: string;
  type: "rhai" | "ludusavi";
  downloadUrl: string;
  htmlUrl: string;
  averageRating: number;
  totalRatings: number;
  verification: ScriptVerification;
  ratings: ScriptRatingEntry[];
}

const scripts = ref<AdminScriptEntry[]>([]);
const loading = ref(true);
const saving = ref<string | null>(null);
const message = ref("");
const messageError = ref(false);
const activeFilter = ref("ALL");
const expandedSlug = ref<string | null>(null);
const scriptContents = ref<Record<string, string>>({});
const notesMap = ref<Record<string, string>>({});

// Audit log state
const showAuditLog = ref(false);
const auditEntries = ref<
  Array<{
    id: string;
    description: string;
    createdAt: string;
    success: boolean;
    user: { username: string; displayName: string } | null;
  }>
>([]);
const auditLoading = ref(false);

async function loadAuditLog() {
  auditLoading.value = true;
  try {
    const response = await $fetch<{
      entries: Array<{
        id: string;
        description: string;
        createdAt: string;
        success: boolean;
        user: { username: string; displayName: string } | null;
      }>;
    }>("/api/v1/admin/audit", {
      params: { eventName: "admin:script:verify", pageSize: 20 },
    });
    auditEntries.value = response.entries;
  } catch {
    // Ignore — audit log may not be accessible
  } finally {
    auditLoading.value = false;
  }
}

function formatAuditDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function auditUserName(entry: {
  user: { username: string; displayName: string } | null;
}): string {
  return entry.user?.displayName ?? entry.user?.username ?? "system";
}

watch(showAuditLog, (visible) => {
  if (visible && auditEntries.value.length === 0) {
    loadAuditLog();
  }
});

const filters = computed(() => [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "VERIFIED", label: "Verified" },
  { value: "REJECTED", label: "Rejected" },
  { value: "NEEDS_WORK", label: "Needs Work" },
]);

const filteredScripts = computed(() => {
  if (activeFilter.value === "ALL") return scripts.value;
  return scripts.value.filter(
    (s) => s.verification.status === activeFilter.value,
  );
});

function filterCount(filter: string): number {
  if (filter === "ALL") return scripts.value.length;
  return scripts.value.filter((s) => s.verification.status === filter).length;
}

async function loadScripts() {
  loading.value = true;
  try {
    scripts.value = await $fetch<AdminScriptEntry[]>(
      "/api/v1/admin/saves/scripts",
    );
    // Initialize notes from existing verification
    for (const script of scripts.value) {
      if (script.verification.notes) {
        notesMap.value[script.slug] = script.verification.notes;
      }
    }
  } catch (e) {
    message.value = `Failed to load scripts: ${e}`;
    messageError.value = true;
  } finally {
    loading.value = false;
  }
}

async function toggleScript(slug: string) {
  if (expandedSlug.value === slug) {
    expandedSlug.value = null;
    return;
  }
  expandedSlug.value = slug;

  // Fetch script content if not already loaded
  if (!scriptContents.value[slug]) {
    try {
      const script = scripts.value.find((s) => s.slug === slug);
      if (script) {
        const content = await $fetch<{ content: string }>(
          `/api/v1/client/saves/scripts/${slug}`,
        );
        scriptContents.value[slug] = content.content;
      }
    } catch {
      // Ignore — content may not be available
    }
  }
}

async function verifyScript(slug: string, status: string) {
  saving.value = slug;
  message.value = "";
  try {
    await $fetch(`/api/v1/admin/saves/scripts/${slug}/verify`, {
      method: "POST",
      body: { status, notes: notesMap.value[slug] || undefined },
    });
    message.value = "Script verification updated";
    messageError.value = false;
    await loadScripts();
    // Refresh audit log if visible
    if (showAuditLog.value) {
      await loadAuditLog();
    }
  } catch (e) {
    message.value = `Failed to update: ${e}`;
    messageError.value = true;
  } finally {
    saving.value = null;
  }
}

function renderStars(rating: number): string {
  const full = Math.round(rating);
  return "★".repeat(full) + "☆".repeat(5 - full);
}

function typeClass(type: string): string {
  return type === "rhai"
    ? "bg-blue-900/50 text-blue-400"
    : "bg-purple-900/50 text-purple-400";
}

function statusClass(status: string): string {
  const classes: Record<string, string> = {
    VERIFIED: "bg-green-900/50 text-green-400",
    PENDING: "bg-yellow-900/50 text-yellow-400",
    REJECTED: "bg-red-900/50 text-red-400",
    NEEDS_WORK: "bg-orange-900/50 text-orange-400",
  };
  return classes[status] ?? "bg-zinc-800 text-zinc-400";
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    VERIFIED: "Verified",
    PENDING: "Pending",
    REJECTED: "Rejected",
    NEEDS_WORK: "Needs Work",
  };
  return labels[status] ?? status;
}

onMounted(loadScripts);
</script>
