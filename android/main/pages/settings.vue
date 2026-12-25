<template>
  <div class="p-4 pb-20">
    <h1 class="text-xl font-bold mb-6">Settings</h1>

    <div class="space-y-6">
      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Server
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-4">
          <div>
            <label class="block text-sm font-medium mb-1">Server URL</label>
            <input
              v-model="serverUrl"
              type="url"
              placeholder="https://headwater.example.com"
              class="w-full bg-zinc-800 border-zinc-700 rounded-lg px-3 py-2 text-sm focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          <button
            @click="saveServerUrl"
            :disabled="saving"
            class="w-full py-2 px-4 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg font-medium transition-colors"
          >
            {{ saving ? "Saving..." : "Save Server URL" }}
          </button>
          <p
            v-if="message"
            class="text-sm"
            :class="messageError ? 'text-red-400' : 'text-green-400'"
          >
            {{ message }}
          </p>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Device
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4 space-y-2 text-sm">
          <div class="flex justify-between">
            <span class="text-zinc-400">Manufacturer</span>
            <span>{{ deviceInfo?.manufacturer || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Model</span>
            <span>{{ deviceInfo?.model || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">Android Version</span>
            <span>{{ deviceInfo?.androidVersion || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">SDK</span>
            <span>{{ deviceInfo?.sdkInt || "—" }}</span>
          </div>
          <div class="flex justify-between">
            <span class="text-zinc-400">ABIs</span>
            <span>{{ deviceInfo?.supportedAbis?.join(", ") || "—" }}</span>
          </div>
        </div>
      </section>

      <section>
        <h2
          class="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3"
        >
          Downloads
        </h2>
        <div class="bg-zinc-900 rounded-lg p-4">
          <label class="flex items-center justify-between cursor-pointer">
            <span class="text-sm">WiFi-only downloads</span>
            <input
              type="checkbox"
              class="rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-500"
              checked
            />
          </label>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
interface DeviceInfo {
  manufacturer: string;
  model: string;
  device: string;
  androidVersion: string;
  sdkInt: number;
  supportedAbis: string[];
}

const serverUrl = ref("");
const saving = ref(false);
const message = ref("");
const messageError = ref(false);
const deviceInfo = ref<DeviceInfo | null>(null);

onMounted(async () => {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    deviceInfo.value = await invoke<DeviceInfo>("get_device_info_command");
  } catch {
    // Tauri not available (browser dev mode)
  }
});

async function saveServerUrl() {
  saving.value = true;
  message.value = "";
  messageError.value = false;

  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_server_url", { url: serverUrl.value });
    message.value = "Server URL saved";
  } catch (e: unknown) {
    message.value =
      e instanceof Error ? e.message : "Failed to save server URL";
    messageError.value = true;
  } finally {
    saving.value = false;
  }
}
</script>
