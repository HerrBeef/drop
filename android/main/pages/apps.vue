<template>
  <div class="p-4 pb-20">
    <div class="flex items-center justify-between mb-4">
      <h1 class="text-xl font-bold">Apps</h1>
      <span v-if="apps.length > 0" class="text-sm text-zinc-500">
        {{ apps.length }} installed
      </span>
    </div>

    <!-- Category filter -->
    <div
      v-if="categories.length > 0"
      class="flex gap-2 overflow-x-auto pb-3 -mx-4 px-4 mb-4"
    >
      <button
        @click="selectedCategory = null"
        class="flex-shrink-0 py-1.5 px-4 rounded-full text-sm transition-colors"
        :class="
          selectedCategory === null
            ? 'bg-blue-600 text-white'
            : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
        "
      >
        All
      </button>
      <button
        v-for="cat in categories"
        :key="cat"
        @click="selectedCategory = cat"
        class="flex-shrink-0 py-1.5 px-4 rounded-full text-sm transition-colors"
        :class="
          selectedCategory === cat
            ? 'bg-blue-600 text-white'
            : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
        "
      >
        {{ categoryDisplayName(cat) }}
      </button>
    </div>

    <!-- Empty state -->
    <div
      v-if="filteredApps.length === 0"
      class="flex flex-col items-center justify-center py-16 text-zinc-500"
    >
      <CubeIcon class="h-16 w-16 mb-4" />
      <p class="text-lg">
        {{
          selectedCategory ? "No apps in this category" : "No apps installed"
        }}
      </p>
      <p class="text-sm mt-1">Apps you install will appear here</p>
      <NuxtLink
        to="/store"
        class="mt-6 py-2 px-6 bg-blue-600 hover:bg-blue-500 rounded-lg font-medium transition-colors"
      >
        Browse Store
      </NuxtLink>
    </div>

    <!-- Apps list -->
    <div v-else class="space-y-3">
      <div
        v-for="app in filteredApps"
        :key="app.packageName"
        class="bg-zinc-900 rounded-lg p-4"
      >
        <div class="flex items-center gap-4">
          <div
            class="w-14 h-14 bg-zinc-800 rounded-lg flex items-center justify-center flex-shrink-0"
          >
            <CubeIcon class="h-7 w-7 text-zinc-600" />
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="font-medium truncate">{{ app.name }}</h3>
            <p class="text-xs text-zinc-500 mt-0.5">
              v{{ app.versionName }}
              <span v-if="app.category" class="ml-2 text-blue-400">
                {{ categoryDisplayName(app.category) }}
              </span>
            </p>
            <p
              v-if="app.androidPermissions && app.androidPermissions.length > 0"
              class="text-xs text-zinc-600 mt-0.5"
            >
              {{ app.androidPermissions.length }} permissions
            </p>
          </div>
          <button
            @click="launchApp(app)"
            :disabled="launching === app.packageName"
            class="py-2 px-4 bg-green-600 hover:bg-green-500 disabled:opacity-50 rounded-lg text-sm font-medium transition-colors flex-shrink-0"
          >
            {{ launching === app.packageName ? "..." : "Open" }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { CubeIcon } from "@heroicons/vue/24/outline";

interface LibraryEntry {
  gameId: string;
  packageName: string;
  name: string;
  versionCode: number;
  versionName: string;
  category: string | null;
  androidPermissions: string[];
}

interface LaunchResult {
  packageName: string;
  success: boolean;
  errorMessage: string | null;
}

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

async function getInvoke(): Promise<Invoke> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke;
}

const apps = ref<LibraryEntry[]>([]);
const categories = ref<string[]>([]);
const selectedCategory = ref<string | null>(null);
const launching = ref<string | null>(null);

const filteredApps = computed(() => {
  if (selectedCategory.value === null) return apps.value;
  return apps.value.filter((a) => a.category === selectedCategory.value);
});

const categoryDisplayNames: Record<string, string> = {
  game: "Games",
  tool: "Tools",
  launcher: "Launchers",
  utility: "Utilities",
  social: "Social",
  entertainment: "Entertainment",
  productivity: "Productivity",
  education: "Education",
  finance: "Finance",
  health: "Health & Fitness",
  navigation: "Navigation",
  shopping: "Shopping",
  other: "Other",
};

function categoryDisplayName(category: string): string {
  return categoryDisplayNames[category] || category;
}

async function refresh() {
  try {
    const invoke = await getInvoke();
    apps.value = await invoke<LibraryEntry[]>("library_list_apps");
    categories.value = await invoke<string[]>("get_app_categories");
  } catch {
    // Tauri not available (browser dev mode)
    apps.value = [];
  }
}

async function launchApp(app: LibraryEntry) {
  launching.value = app.packageName;
  try {
    const invoke = await getInvoke();
    await invoke<LaunchResult>("launch_game", {
      packageName: app.packageName,
      gameId: app.gameId,
    });
  } catch {
    // Ignore errors in dev mode
  } finally {
    launching.value = null;
  }
}

onMounted(() => {
  refresh();
});
</script>
