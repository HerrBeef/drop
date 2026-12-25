<template>
  <div
    class="flex flex-col items-center justify-center min-h-[calc(100vh-4rem)] p-6 pb-20"
  >
    <img src="/headwater.svg" alt="Headwater" class="h-24 w-24 mb-6" />
    <h1 class="text-2xl font-bold mb-2">Headwater</h1>
    <p class="text-zinc-400 text-center mb-8">
      Your self-hosted game distribution platform
    </p>

    <div v-if="!isConfigured" class="w-full max-w-sm">
      <p class="text-zinc-400 text-center mb-4">
        Connect to your Headwater server to get started
      </p>
      <NuxtLink
        to="/settings"
        class="block w-full py-3 px-4 bg-blue-600 hover:bg-blue-500 rounded-lg text-center font-medium transition-colors"
      >
        Connect to Server
      </NuxtLink>
    </div>

    <div v-else class="w-full max-w-sm space-y-3">
      <NuxtLink
        to="/library"
        class="block w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-center font-medium transition-colors"
      >
        Browse Library
      </NuxtLink>
      <NuxtLink
        to="/store"
        class="block w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-center font-medium transition-colors"
      >
        Open Store
      </NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
interface ServerStatus {
  configured: boolean;
  serverUrl: string | null;
}

const isConfigured = ref(false);

onMounted(async () => {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const status = await invoke<ServerStatus>("get_server_status");
    isConfigured.value = status.configured;
  } catch {
    // Tauri not available (browser dev mode)
    isConfigured.value = false;
  }
});
</script>
