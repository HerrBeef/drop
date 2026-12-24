<template>
  <div class="space-y-6 max-w-3xl">
    <div class="sm:flex sm:items-center">
      <div class="sm:flex-auto">
        <h1 class="text-base font-semibold text-zinc-100">
          {{
            isNew
              ? $t("library.admin.redistributables.createTitle")
              : $t("library.admin.redistributables.editTitle")
          }}
        </h1>
        <p class="mt-2 text-sm text-zinc-400">
          {{ $t("library.admin.redistributables.formDescription") }}
        </p>
      </div>
    </div>

    <form class="space-y-6" @submit.prevent="save">
      <!-- Basic info -->
      <div class="space-y-4 p-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md">
        <h2 class="text-sm font-semibold text-zinc-100">
          {{ $t("library.admin.redistributables.basicInfo") }}
        </h2>

        <div>
          <label class="block text-sm font-medium text-zinc-100">
            {{ $t("library.admin.redistributables.name") }}
          </label>
          <input
            v-model="form.name"
            type="text"
            required
            class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
          />
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-zinc-100">
              {{ $t("library.admin.redistributables.version") }}
            </label>
            <input
              v-model="form.version"
              type="text"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-zinc-100">
              {{ $t("library.admin.redistributables.publisher") }}
            </label>
            <input
              v-model="form.publisher"
              type="text"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-zinc-100">
            {{ $t("library.admin.redistributables.category") }}
          </label>
          <input
            v-model="form.category"
            type="text"
            class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-zinc-100">
            {{ $t("library.admin.redistributables.descriptionLabel") }}
          </label>
          <textarea
            v-model="form.description"
            rows="3"
            class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-zinc-100">
            {{ $t("library.admin.redistributables.notes") }}
          </label>
          <textarea
            v-model="form.notes"
            rows="4"
            class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
          />
        </div>
      </div>

      <!-- Platforms -->
      <div class="space-y-4 p-4 bg-zinc-950 ring-1 ring-zinc-800 rounded-md">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-zinc-100">
            {{ $t("library.admin.redistributables.platforms") }}
          </h2>
          <button
            type="button"
            class="rounded-md bg-zinc-800 px-3 py-1.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"
            @click="addPlatform"
          >
            {{ $t("library.admin.redistributables.addPlatform") }}
          </button>
        </div>

        <div
          v-if="form.platforms.length === 0"
          class="text-zinc-400 text-sm text-center py-4"
        >
          {{ $t("library.admin.redistributables.noPlatforms") }}
        </div>

        <div
          v-for="(platform, idx) in form.platforms"
          :key="idx"
          class="space-y-3 p-3 bg-zinc-900 ring-1 ring-zinc-700 rounded-md"
        >
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-medium text-zinc-200">
              {{ $t("library.admin.redistributables.platformConfig") }}
              {{ idx + 1 }}
            </h3>
            <button
              type="button"
              class="text-red-400 hover:text-red-300 text-sm"
              @click="removePlatform(idx)"
            >
              {{ $t("common.delete") }}
            </button>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div>
              <label class="block text-xs font-medium text-zinc-400">
                {{ $t("library.admin.redistributables.platform") }}
              </label>
              <select
                v-model="platform.platform"
                class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
                @change="platform.packageFormat = ''"
              >
                <option value="windows">
                  {{ $t("library.admin.redistributables.windows") }}
                </option>
                <option value="linux">
                  {{ $t("library.admin.redistributables.linux") }}
                </option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-zinc-400">
                {{ $t("library.admin.redistributables.hostPlatform") }}
              </label>
              <select
                v-model="platform.hostPlatform"
                class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
                @change="platform.packageFormat = ''"
              >
                <option value="windows">
                  {{ $t("library.admin.redistributables.windows") }}
                </option>
                <option value="linux">
                  {{ $t("library.admin.redistributables.linux") }}
                </option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-zinc-400">
                {{ $t("library.admin.redistributables.sourceType") }}
              </label>
              <select
                v-model="platform.sourceType"
                class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
                @change="handleSourceTypeChange(platform)"
              >
                <option value="url">
                  {{ $t("library.admin.redistributables.sourceUrl") }}
                </option>
                <option value="server">
                  {{ $t("library.admin.redistributables.sourceServer") }}
                </option>
                <option value="manual">
                  {{ $t("library.admin.redistributables.sourceManual") }}
                </option>
              </select>
            </div>
          </div>

          <div v-if="platform.sourceType === 'server'">
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.objectId") }}
            </label>
            <input
              v-model="platform.objectId"
              type="text"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
            />
          </div>

          <div v-if="platform.sourceType === 'url'">
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.downloadUrl") }}
            </label>
            <input
              v-model="platform.downloadUrl"
              type="url"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
              placeholder="https://..."
            />
          </div>

          <div v-if="platform.sourceType !== 'manual'">
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.sha256") }}
            </label>
            <input
              v-model="platform.sha256"
              type="text"
              :required="Boolean(platform.packageFormat)"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
              placeholder="e3b0c442..."
            />
          </div>

          <div v-if="platform.sourceType !== 'manual'">
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.size") }}
            </label>
            <input
              v-model="platform.size"
              type="number"
              min="1"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
            />
          </div>

          <div
            v-if="
              platform.platform === 'linux' &&
              platform.hostPlatform === 'linux' &&
              platform.installMode === 'native'
            "
          >
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.packageFormat") }}
            </label>
            <select
              v-model="platform.packageFormat"
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
              @change="platform.installCommand = ''"
            >
              <option value="">
                {{ $t("library.admin.redistributables.formatCustom") }}
              </option>
              <option value="tar">
                {{ $t("library.admin.redistributables.formatTar") }}
              </option>
              <option value="deb">
                {{ $t("library.admin.redistributables.formatDeb") }}
              </option>
              <option value="rpm">
                {{ $t("library.admin.redistributables.formatRpm") }}
              </option>
              <option value="appimage">
                {{ $t("library.admin.redistributables.formatAppImage") }}
              </option>
            </select>
            <p class="mt-1 text-xs text-zinc-500">
              {{ $t("library.admin.redistributables.packageFormatHint") }}
            </p>
          </div>

          <div v-if="!platform.packageFormat">
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.installCommand") }}
            </label>
            <input
              v-model="platform.installCommand"
              type="text"
              required
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
              placeholder="{file} /quiet /norestart"
            />
            <p class="mt-1 text-xs text-zinc-500">
              {{ $t("library.admin.redistributables.installCommandHint") }}
            </p>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-zinc-400">
                {{ $t("library.admin.redistributables.installMode") }}
              </label>
              <select
                v-model="platform.installMode"
                class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
                @change="platform.packageFormat = ''"
              >
                <option value="native">
                  {{ $t("library.admin.redistributables.modeNative") }}
                </option>
                <option value="proton-prefix">
                  {{ $t("library.admin.redistributables.modeProton") }}
                </option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-zinc-400">
                {{ $t("library.admin.redistributables.detectionType") }}
              </label>
              <select
                v-model="platform.detectionType"
                class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
                @change="handleDetectionTypeChange(platform)"
              >
                <option value="file">
                  {{ $t("library.admin.redistributables.detectFile") }}
                </option>
                <option value="registry">
                  {{ $t("library.admin.redistributables.detectRegistry") }}
                </option>
                <option value="command">
                  {{ $t("library.admin.redistributables.detectCommand") }}
                </option>
                <option value="proton-file">
                  {{ $t("library.admin.redistributables.detectProtonFile") }}
                </option>
              </select>
            </div>
          </div>

          <div>
            <label class="block text-xs font-medium text-zinc-400">
              {{ $t("library.admin.redistributables.detectionValue") }}
            </label>
            <input
              v-model="platform.detectionValue"
              type="text"
              required
              class="mt-1 block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-sm text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600"
              placeholder="C:\Windows\System32\msvcp140.dll"
            />
            <p v-if="platform.packageFormat" class="mt-1 text-xs text-zinc-500">
              {{
                $t("library.admin.redistributables.detectionValueNativeHint")
              }}
            </p>
          </div>
        </div>
      </div>

      <!-- Actions -->
      <div class="flex items-center gap-x-3">
        <button
          type="submit"
          :disabled="saving"
          class="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-500 disabled:opacity-50"
        >
          {{ saving ? $t("loading") : $t("common.save") }}
        </button>
        <NuxtLink
          to="/admin/redistributables"
          class="rounded-md bg-zinc-800 px-4 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"
        >
          {{ $t("cancel") }}
        </NuxtLink>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
definePageMeta({
  layout: "admin",
});

interface PlatformForm {
  id?: string;
  platform: "windows" | "linux";
  hostPlatform: "windows" | "linux";
  sourceType: "server" | "url" | "manual";
  objectId?: string;
  downloadUrl?: string;
  sha256?: string;
  size?: number | string;
  installCommand: string;
  installMode: "native" | "proton-prefix";
  packageFormat: "" | "tar" | "deb" | "rpm" | "appimage";
  detectionType: "file" | "registry" | "command" | "proton-file";
  detectionValue: string;
}

const route = useRoute();
const router = useRouter();
const isNew = route.path.endsWith("/new");
const redistributableId = isNew ? null : (route.params.id as string);

const saving = ref(false);

const form = ref({
  name: "",
  description: "",
  notes: "",
  version: "",
  publisher: "",
  category: "runtime",
  platforms: [] as PlatformForm[],
});

if (!isNew && redistributableId) {
  const existing = await $headwaterFetch<{
    name: string;
    description: string;
    notes: string;
    version: string;
    publisher: string;
    category: string;
    platforms: Array<{
      id: string;
      platform: string;
      hostPlatform: string | null;
      sourceType: string;
      objectId: string | null;
      downloadUrl: string | null;
      sha256: string | null;
      size: number | string | null;
      installCommand: string;
      installMode: string;
      packageFormat: string | null;
      detectionType: string;
      detectionValue: string;
    }>;
  }>(`/api/v1/admin/redistributables/${redistributableId}`);

  form.value = {
    name: existing.name,
    description: existing.description,
    notes: existing.notes ?? "",
    version: existing.version,
    publisher: existing.publisher,
    category: existing.category,
    platforms: existing.platforms.map((p) => ({
      id: p.id,
      platform: p.platform.toLowerCase() as "windows" | "linux",
      hostPlatform: (p.hostPlatform ?? p.platform).toLowerCase() as
        | "windows"
        | "linux",
      sourceType: p.sourceType.toLowerCase() as "server" | "url" | "manual",
      objectId: p.objectId ?? undefined,
      downloadUrl: p.downloadUrl ?? undefined,
      sha256: p.sha256 ?? undefined,
      size: p.size?.toString() ?? undefined,
      installCommand: p.installCommand,
      installMode: (p.installMode === "ProtonPrefix"
        ? "proton-prefix"
        : "native") as "native" | "proton-prefix",
      packageFormat: (p.packageFormat?.toLowerCase() ??
        "") as PlatformForm["packageFormat"],
      detectionType: p.detectionType.toLowerCase() as
        | "file"
        | "registry"
        | "command"
        | "proton-file",
      detectionValue: p.detectionValue,
    })),
  };
}

function addPlatform() {
  form.value.platforms.push({
    platform: "windows",
    hostPlatform: "windows",
    sourceType: "url",
    installCommand: "",
    installMode: "native",
    packageFormat: "",
    detectionType: "file",
    detectionValue: "",
  });
}

function removePlatform(idx: number) {
  form.value.platforms.splice(idx, 1);
}

function handleSourceTypeChange(platform: PlatformForm) {
  if (platform.sourceType === "manual") {
    platform.packageFormat = "";
  }
}

function handleDetectionTypeChange(platform: PlatformForm) {
  if (!["file", "command"].includes(platform.detectionType)) {
    platform.packageFormat = "";
  }
}

async function save() {
  saving.value = true;
  const body = {
    ...form.value,
    platforms: form.value.platforms.map((platform) => ({
      ...platform,
      packageFormat: platform.packageFormat || undefined,
      size:
        platform.size === undefined || platform.size === ""
          ? undefined
          : Number(platform.size),
    })),
  };
  try {
    if (isNew) {
      await $headwaterFetch("/api/v1/admin/redistributables", {
        method: "POST",
        body,
      });
    } else {
      await $headwaterFetch(
        `/api/v1/admin/redistributables/${redistributableId}`,
        {
          method: "PATCH",
          body,
        },
      );
    }
    router.push("/admin/redistributables");
  } finally {
    saving.value = false;
  }
}
</script>
