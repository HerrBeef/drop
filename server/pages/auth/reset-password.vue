<template>
  <div class="flex min-h-screen flex-1 bg-zinc-900">
    <div
      class="flex flex-1 flex-col justify-center px-4 py-12 sm:px-6 lg:flex-none lg:px-20 xl:px-24"
    >
      <div class="mx-auto w-full max-w-sm lg:w-96">
        <ApplicationLogo class="h-10 w-auto" />
        <h2
          class="mt-8 text-2xl font-bold font-display leading-9 tracking-tight text-zinc-100"
        >
          {{ $t("auth.resetPassword.title") }}
        </h2>
        <p class="mt-2 text-sm leading-6 text-zinc-400">
          {{ $t("auth.resetPassword.subheader") }}
        </p>

        <form class="mt-10 space-y-6" @submit.prevent="resetPassword">
          <div>
            <label
              for="password"
              class="block text-sm font-medium leading-6 text-zinc-300"
              >{{ $t("auth.password") }}</label
            >
            <p
              :class="[
                validPassword ? 'text-blue-400' : 'text-red-500',
                'mt-1 block text-xs font-medium leading-6',
              ]"
            >
              {{ $t("auth.register.passwordFormat") }}
            </p>
            <input
              id="password"
              v-model="password"
              name="password"
              type="password"
              autocomplete="new-password"
              required
              class="mt-2 block w-full rounded-md border-0 py-1.5 px-3 shadow-sm bg-zinc-950/20 text-zinc-300 ring-1 ring-inset ring-zinc-800 placeholder:text-zinc-400 focus:ring-2 focus:ring-inset focus:ring-blue-600 sm:text-sm sm:leading-6"
            />
          </div>

          <div>
            <label
              for="confirm-password"
              class="block text-sm font-medium leading-6 text-zinc-300"
              >{{ $t("auth.confirmPassword") }}</label
            >
            <p
              :class="[
                validConfirmPassword ? 'text-blue-400' : 'text-red-500',
                'mt-1 block text-xs font-medium leading-6',
              ]"
            >
              {{ $t("auth.register.confirmPasswordFormat") }}
            </p>
            <input
              id="confirm-password"
              v-model="confirmPassword"
              name="confirm-password"
              type="password"
              autocomplete="new-password"
              required
              class="mt-2 block w-full rounded-md border-0 py-1.5 px-3 shadow-sm bg-zinc-950/20 text-zinc-300 ring-1 ring-inset ring-zinc-800 placeholder:text-zinc-400 focus:ring-2 focus:ring-inset focus:ring-blue-600 sm:text-sm sm:leading-6"
            />
          </div>

          <LoadingButton type="submit" class="w-full" :loading="loading">
            {{ $t("auth.resetPassword.submit") }}
          </LoadingButton>

          <div v-if="error" class="mt-1 rounded-md bg-red-600/10 p-4">
            <div class="flex">
              <XCircleIcon class="h-5 w-5 text-red-600" aria-hidden="true" />
              <h3 class="ml-3 text-sm font-medium text-red-600">
                {{ error }}
              </h3>
            </div>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { XCircleIcon } from "@heroicons/vue/20/solid";
import { FetchError } from "ofetch";

const route = useRoute();
const { t } = useI18n();
const password = ref("");
const confirmPassword = ref("");
const loading = ref(false);
const error = ref<string | undefined>();

const validPassword = computed(() => password.value.length >= 8);
const validConfirmPassword = computed(
  () => password.value === confirmPassword.value,
);

async function resetPassword() {
  if (!validPassword.value || !validConfirmPassword.value) return;

  loading.value = true;
  error.value = undefined;
  try {
    const { result } = await $headwaterFetch("/api/v1/auth/reset-password", {
      method: "POST",
      body: {
        password: password.value,
        rememberMe: route.query.rememberMe === "true",
      },
    });
    if (result == "2fa") {
      await navigateTo({ path: "/auth/mfa", query: route.query });
      return;
    }
    await completeSignin();
  } catch (e) {
    error.value =
      e instanceof FetchError
        ? e.data.message || t("errors.unknown")
        : t("errors.unknown");
  } finally {
    loading.value = false;
  }
}

definePageMeta({
  layout: false,
});

useHead({
  title: t("auth.resetPassword.title"),
});
</script>
