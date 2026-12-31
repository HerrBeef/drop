<template>
  <div class="w-full space-y-3">
    <div>
      <div
        class="flex w-full rounded-md shadow-sm bg-zinc-950 ring-1 ring-inset ring-zinc-800 focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600"
      >
        <span
          class="flex select-none items-center gap-x-0.5 pl-3 text-zinc-500 sm:text-sm"
        >
          <div class="relative">
            <InformationCircleIcon class="peer size-4" />
            <div
              class="z-50 w-64 transition duration-100 opacity-0 shadow peer-hover:opacity-100 absolute left-0 p-2 bg-zinc-900 rounded text-xs text-zinc-300"
            >
              {{ $t("library.admin.launchRow.currentDirHint") }}
            </div>
          </div>
          {{ $t("library.admin.import.version.installDir") }}
        </span>
        <Combobox
          as="div"
          :value="setup.launch"
          nullable
          class="w-full"
          @update:model-value="(v) => updateLaunchCommand(v)"
        >
          <div class="relative">
            <ComboboxInput
              class="block flex-1 border-0 py-1.5 pl-1 w-full bg-transparent text-zinc-100 placeholder:text-zinc-400 focus:ring-0 sm:text-sm sm:leading-6"
              :placeholder="
                $t('library.admin.import.version.launchPlaceholder')
              "
              @change="launchProcessQuery = $event.target.value"
              @blur="launchProcessQuery = ''"
            />
            <ComboboxButton
              v-if="launchFilteredVersionGuesses?.length ?? 0 > 0"
              class="absolute inset-y-0 right-0 flex items-center rounded-r-md px-2 focus:outline-none"
            >
              <ChevronUpDownIcon
                class="size-5 text-gray-400"
                aria-hidden="true"
              />
            </ComboboxButton>

            <ComboboxOptions
              class="absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-md bg-zinc-900 py-1 text-base shadow-lg ring-1 ring-white/5 focus:outline-none sm:text-sm"
            >
              <ComboboxOption
                v-for="guess in launchFilteredVersionGuesses"
                :key="guess.filename"
                v-slot="{ active, selected }"
                :value="guess.filename"
                as="template"
              >
                <li
                  :class="[
                    'relative cursor-default select-none py-2 pl-3 pr-9',
                    active
                      ? 'bg-blue-600 text-white outline-none'
                      : 'text-zinc-100',
                  ]"
                >
                  <span
                    :class="[
                      'inline-flex items-center gap-x-2 block truncate',
                      selected && 'font-semibold',
                    ]"
                  >
                    {{ guess.filename }}
                    <component
                      :is="PLATFORM_ICONS[guess.platform]"
                      class="size-5"
                    />
                  </span>

                  <span
                    v-if="selected"
                    :class="[
                      'absolute inset-y-0 right-0 flex items-center pr-4',
                      active ? 'text-white' : 'text-blue-600',
                    ]"
                  >
                    <CheckIcon class="size-5" aria-hidden="true" />
                  </span>
                </li>
              </ComboboxOption>
              <ComboboxOption
                v-if="launchProcessQuery && setup.launch !== launchProcessQuery"
                v-slot="{ active, selected }"
                :value="launchProcessQuery"
              >
                <li
                  :class="[
                    'relative cursor-default select-none py-2 pl-3 pr-9',
                    active
                      ? 'bg-blue-600 text-white outline-none'
                      : 'text-zinc-100',
                  ]"
                >
                  <span
                    :class="['block truncate', selected && 'font-semibold']"
                  >
                    {{ launchProcessQuery }}
                  </span>

                  <span
                    v-if="selected"
                    :class="[
                      'absolute inset-y-0 right-0 flex items-center pr-4',
                      active ? 'text-white' : 'text-blue-600',
                    ]"
                  >
                    <CheckIcon class="size-5" aria-hidden="true" />
                  </span>
                </li>
              </ComboboxOption>
            </ComboboxOptions>
          </div>
        </Combobox>
      </div>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <SelectorPlatform
        :model-value="setup.platform"
        @update:model-value="updatePlatform"
      >
        {{ $t("library.admin.import.version.platform") }}
      </SelectorPlatform>
      <SelectorPlatform
        :model-value="setup.hostPlatform"
        @update:model-value="updateHostPlatform"
      >
        {{ $t("library.admin.import.version.hostPlatform") }}
      </SelectorPlatform>
    </div>
    <label class="block text-sm font-medium leading-6 text-zinc-100">
      {{ $t("library.admin.import.version.installMode") }}
      <select
        v-model="setup.installMode"
        class="mt-2 block w-full rounded-md border-0 bg-zinc-950 py-1.5 px-3 text-zinc-100 shadow-sm ring-1 ring-inset ring-zinc-800 focus:ring-2 focus:ring-blue-600 sm:text-sm sm:leading-6"
      >
        <option :value="PostInstallMode.Native">
          {{ $t("library.admin.import.version.nativeMode") }}
        </option>
        <option :value="PostInstallMode.ProtonPrefix">
          {{ $t("library.admin.import.version.protonPrefixMode") }}
        </option>
        <option :value="PostInstallMode.Apk">
          {{ $t("library.admin.import.version.apkMode") }}
        </option>
      </select>
    </label>
  </div>
</template>

<script setup lang="ts">
import {
  Combobox,
  ComboboxButton,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
} from "@headlessui/vue";
import { CheckIcon, ChevronUpDownIcon } from "@heroicons/vue/20/solid";
import { InformationCircleIcon } from "@heroicons/vue/24/outline";
import { PostInstallMode, type Platform } from "~/prisma/client/enums";
import type { ImportVersion } from "~/server/api/v1/admin/import/version/index.post";
import type { VersionGuess } from "~/server/internal/library";

const setup = defineModel<(typeof ImportVersion.infer)["setups"][number]>({
  required: true,
});

const props = defineProps<{
  versionGuesses: Array<VersionGuess> | undefined;
}>();

const launchProcessQuery = ref("");

const launchFilteredVersionGuesses = computed(() =>
  props.versionGuesses?.filter((e) =>
    e.filename.toLowerCase().includes(launchProcessQuery.value.toLowerCase()),
  ),
);

function updateLaunchCommand(command: string) {
  setup.value.launch = command;

  if (setup.value.platform === undefined) {
    const autosetGuess = props.versionGuesses?.find(
      (v) => v.filename == command && v.type === "platform",
    );
    if (autosetGuess) {
      setup.value.platform = autosetGuess.platform;
      setup.value.hostPlatform = autosetGuess.platform;
    }
  }
}

function updatePlatform(value: Platform | undefined) {
  if (value) setup.value.platform = value;
}

function updateHostPlatform(value: Platform | undefined) {
  if (value) setup.value.hostPlatform = value;
}
</script>
