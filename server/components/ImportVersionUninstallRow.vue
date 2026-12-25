<template>
  <div class="w-full space-y-3">
    <div
      class="flex w-full rounded-md shadow-sm bg-zinc-950 ring-1 ring-inset ring-zinc-800 focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600"
    >
      <input
        v-model="configuration.command"
        type="text"
        class="block flex-1 border-0 py-1.5 px-3 bg-transparent text-zinc-100 placeholder:text-zinc-400 focus:ring-0 sm:text-sm sm:leading-6"
        :placeholder="$t('library.admin.import.version.uninstallPlaceholder')"
      />
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <SelectorPlatform
        :model-value="configuration.platform"
        @update:model-value="updatePlatform"
      >
        {{ $t("library.admin.import.version.platform") }}
      </SelectorPlatform>
      <SelectorPlatform
        :model-value="configuration.hostPlatform"
        @update:model-value="updateHostPlatform"
      >
        {{ $t("library.admin.import.version.hostPlatform") }}
      </SelectorPlatform>
    </div>
    <label class="block text-sm font-medium leading-6 text-zinc-100">
      {{ $t("library.admin.import.version.installMode") }}
      <select
        v-model="configuration.installMode"
        class="mt-2 block w-full rounded-md border-0 bg-zinc-950 py-1.5 px-3 text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-800 focus:ring-2 focus:ring-blue-600 sm:text-sm sm:leading-6"
      >
        <option :value="PostInstallMode.Native">
          {{ $t("library.admin.import.version.nativeMode") }}
        </option>
        <option :value="PostInstallMode.ProtonPrefix">
          {{ $t("library.admin.import.version.protonPrefixMode") }}
        </option>
      </select>
    </label>
  </div>
</template>

<script setup lang="ts">
import { PostInstallMode, type Platform } from "~/prisma/client/enums";
import type { ImportVersion } from "~/server/api/v1/admin/import/version/index.post";

const configuration = defineModel<
  (typeof ImportVersion.infer)["uninstallConfigurations"][number]
>({ required: true });

function updatePlatform(value: Platform | undefined) {
  if (value) configuration.value.platform = value;
}

function updateHostPlatform(value: Platform | undefined) {
  if (value) configuration.value.hostPlatform = value;
}
</script>
