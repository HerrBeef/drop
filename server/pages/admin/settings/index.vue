<template>
  <div>
    <form class="space-y-4" @submit.prevent="() => saveSettings()">
      <div class="pb-4 border-b border-zinc-700 w-2xl mt-2">
        <h2 class="text-xl font-semibold text-zinc-100">
          {{ $t("settings.admin.general.title") }}
        </h2>

        <div class="mt-4">
          <label
            for="serverName"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.general.serverName") }}</label
          >
          <div class="mt-2">
            <input
              id="name"
              v-model="settings.generalSettings.serverName"
              type="text"
              name="serverName"
              :placeholder="$t('settings.admin.general.serverNamePlaceholder')"
              class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              @input="(event) => updateServerName(event)"
            />
          </div>
        </div>

        <div class="mt-4">
          <p for="logo" class="block text-sm/6 font-medium text-zinc-100">
            {{ $t("settings.admin.general.logo") }}
          </p>
          <ul class="flex gap-3">
            <li class="w-40 flex flex-col items-center">
              <div class="flex items-center max-w-25 mt-2 mb-2 h-full">
                <ImageUpload
                  :hover-text="$t('settings.admin.general.uploadLogo')"
                  :open-modal="openModal"
                  :object-id="mCustomLogoObjectId"
                  :image-alt="$t('settings.admin.general.applicationLogo')"
                />
              </div>
              <label class="flex flex-col text-zinc-100 text-sm items-center">
                <div class="flex items-center">
                  <input
                    v-model="settings.generalSettings.mLogoObjectId"
                    class="mr-1"
                    type="radio"
                    name="mLogoObjectId"
                    :value="mCustomLogoObjectId"
                    @input="updateFormLogo"
                  />
                  {{ $t("settings.admin.general.customLogo") }}
                </div>
              </label>
            </li>
            <li class="w-40 flex flex-col items-center">
              <div class="flex w-25 mt-2 mb-2 h-full">
                <HeadwaterLogo @click="() => updateFormLogo(null)" />
              </div>
              <label class="flex flex-col text-zinc-100 text-sm items-center">
                <div class="flex items-center">
                  <input
                    v-model="settings.generalSettings.mLogoObjectId"
                    class="mr-1"
                    type="radio"
                    name="isDefaultLogo"
                    :checked="settings.generalSettings.mLogoObjectId === null"
                    :value="null"
                    @input="() => updateFormLogo(null)"
                  />
                  {{ $t("settings.admin.general.defaultLogo") }}
                </div>
              </label>
            </li>
          </ul>
        </div>
      </div>

      <div class="pb-4 border-b border-zinc-700 w-2xl mt-2">
        <h2 class="text-xl font-semibold text-zinc-100">
          {{ $t("settings.admin.ps3netsrv.title") }}
        </h2>
        <p class="mt-1 text-sm text-zinc-400">
          {{ $t("settings.admin.ps3netsrv.description") }}
        </p>

        <div class="mt-4 flex items-center gap-x-2">
          <input
            id="ps3netsrvEnabled"
            v-model="settings.ps3netsrv.enabled"
            type="checkbox"
            name="ps3netsrvEnabled"
            class="size-4 rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-600"
            @change="allowSave = true"
          />
          <label
            for="ps3netsrvEnabled"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.ps3netsrv.enabled") }}</label
          >
        </div>

        <div class="mt-4">
          <label
            for="ps3netsrvBindAddress"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.ps3netsrv.bindAddress") }}</label
          >
          <div class="mt-2">
            <input
              id="ps3netsrvBindAddress"
              v-model="settings.ps3netsrv.bindAddress"
              type="text"
              name="ps3netsrvBindAddress"
              class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              @input="allowSave = true"
            />
          </div>
          <p class="mt-1 text-sm text-zinc-400">
            {{ $t("settings.admin.ps3netsrv.bindAddressDescription") }}
          </p>
        </div>

        <div class="mt-4">
          <label
            for="ps3netsrvPort"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.ps3netsrv.port") }}</label
          >
          <div class="mt-2">
            <input
              id="ps3netsrvPort"
              v-model.number="settings.ps3netsrv.port"
              type="number"
              min="1"
              max="65535"
              name="ps3netsrvPort"
              class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 placeholder:text-zinc-400 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              @input="allowSave = true"
            />
          </div>
        </div>

        <p class="mt-4 rounded-md bg-yellow-600/10 p-3 text-sm text-yellow-500">
          {{ $t("settings.admin.ps3netsrv.securityWarning") }}
        </p>
      </div>

      <div class="pb-4 border-b border-zinc-700 w-2xl mt-2">
        <h2 class="text-xl font-semibold text-zinc-100">
          {{ $t("settings.admin.auditLogs.title") }}
        </h2>
        <p class="mt-1 text-sm text-zinc-400">
          {{ $t("settings.admin.auditLogs.description") }}
        </p>

        <div class="mt-4 flex items-center gap-x-2">
          <input
            id="auditLogCleanupEnabled"
            v-model="settings.auditLogs.cleanupEnabled"
            type="checkbox"
            name="auditLogCleanupEnabled"
            class="size-4 rounded border-zinc-700 bg-zinc-800 text-blue-600 focus:ring-blue-600"
            @change="allowSave = true"
          />
          <label
            for="auditLogCleanupEnabled"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.auditLogs.cleanupEnabled") }}</label
          >
        </div>

        <div class="mt-4">
          <label
            for="auditLogRetentionDays"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.auditLogs.retentionPeriod") }}</label
          >
          <div class="mt-2">
            <select
              id="auditLogRetentionDays"
              v-model.number="settings.auditLogs.retentionDays"
              name="auditLogRetentionDays"
              class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              @change="allowSave = true"
            >
              <option :value="1">
                {{ $t("settings.admin.auditLogs.retention24h") }}
              </option>
              <option :value="7">
                {{ $t("settings.admin.auditLogs.retention7d") }}
              </option>
              <option :value="30">
                {{ $t("settings.admin.auditLogs.retention30d") }}
              </option>
              <option :value="90">
                {{ $t("settings.admin.auditLogs.retention90d") }}
              </option>
              <option :value="365">
                {{ $t("settings.admin.auditLogs.retention1y") }}
              </option>
            </select>
          </div>
          <p class="mt-1 text-sm text-zinc-400">
            {{ $t("settings.admin.auditLogs.retentionDescription") }}
          </p>
        </div>

        <div class="mt-4">
          <label
            for="auditLogCleanupInterval"
            class="block text-sm/6 font-medium text-zinc-100"
            >{{ $t("settings.admin.auditLogs.cleanupInterval") }}</label
          >
          <div class="mt-2">
            <select
              id="auditLogCleanupInterval"
              v-model.number="settings.auditLogs.cleanupIntervalHours"
              name="auditLogCleanupInterval"
              class="block w-full rounded-md bg-zinc-800 px-3 py-1.5 text-base text-zinc-100 outline outline-1 -outline-offset-1 outline-zinc-700 focus:outline focus:outline-2 focus:-outline-offset-2 focus:outline-blue-600 sm:text-sm/6"
              @change="allowSave = true"
            >
              <option :value="1">
                {{ $t("settings.admin.auditLogs.interval1h") }}
              </option>
              <option :value="6">
                {{ $t("settings.admin.auditLogs.interval6h") }}
              </option>
              <option :value="12">
                {{ $t("settings.admin.auditLogs.interval12h") }}
              </option>
              <option :value="24">
                {{ $t("settings.admin.auditLogs.interval24h") }}
              </option>
              <option :value="168">
                {{ $t("settings.admin.auditLogs.interval7d") }}
              </option>
            </select>
          </div>
          <p class="mt-1 text-sm text-zinc-400">
            {{ $t("settings.admin.auditLogs.intervalDescription") }}
          </p>
        </div>
      </div>

      <ModalUploadFile
        v-model="uploadLogoOpen"
        :endpoint="`/api/v1/admin/settings/logo`"
        accept="image/*"
        @upload="updateLogo"
      />

      <LoadingButton
        type="submit"
        class="inline-flex w-full shadow-sm sm:w-auto"
        :loading="saving"
        :disabled="!allowSave"
      >
        {{ allowSave ? $t("common.save") : $t("common.saved") }}
      </LoadingButton>
    </form>
  </div>
</template>

<script setup lang="ts">
import { FetchError } from "ofetch";
import type { Settings } from "~/server/internal/utils/types";

const { t } = useI18n();

definePageMeta({
  layout: "admin",
});

useHead({
  title: t("settings.admin.title"),
});

const settings = ref<Settings>(await $headwaterFetch("/api/v1/settings"));

const allowSave = ref<boolean>(false);
const uploadLogoOpen = ref<boolean>(false);

const mCustomLogoObjectId = ref<string>(
  settings.value.generalSettings.mLogoObjectId || "",
);

const updateServerName = (event: InputEvent) => {
  settings.value.generalSettings.serverName =
    (event.target as HTMLInputElement)?.value || "";
  allowSave.value = true;
};

const openModal = () => {
  uploadLogoOpen.value = true;
};

const saving = ref<boolean>(false);

async function saveSettings() {
  saving.value = true;
  try {
    settings.value = await $headwaterFetch("/api/v1/admin/settings", {
      method: "PATCH",
      body: {
        generalSettings: {
          serverName: settings.value.generalSettings.serverName,
          mLogoObjectId: settings.value.generalSettings.mLogoObjectId,
        },
        ps3netsrv: {
          enabled: settings.value.ps3netsrv.enabled,
          bindAddress: settings.value.ps3netsrv.bindAddress,
          port: settings.value.ps3netsrv.port,
        },
        auditLogs: {
          cleanupEnabled: settings.value.auditLogs.cleanupEnabled,
          retentionDays: settings.value.auditLogs.retentionDays,
          cleanupIntervalHours: settings.value.auditLogs.cleanupIntervalHours,
        },
      },
    });
    window.location.reload();
  } catch (e) {
    createModal(
      ModalType.Notification,
      {
        title: `Failed to save settings.`,
        description:
          e instanceof FetchError
            ? (e.statusMessage ?? e.message)
            : (e as string).toString(),
      },
      (_, c) => c(),
    );
  }
  saving.value = false;
  allowSave.value = false;
}

function updateLogo(response: { id: string }) {
  mCustomLogoObjectId.value = response.id;
  settings.value.generalSettings.mLogoObjectId = response.id;
  allowSave.value = true;
}

const updateFormLogo = (event: InputEvent | null) => {
  settings.value.generalSettings.mLogoObjectId =
    (event?.target as HTMLInputElement)?.value || null;
  allowSave.value = true;
};
</script>
