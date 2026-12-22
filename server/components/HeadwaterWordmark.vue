<template>
  <div class="inline-flex justify-center items-center gap-x-1 -mb-1">
    <ApplicationLogo aria-hidden="true" class="h-6" />
    <span class="text-blue-400 font-display font-bold text-xl uppercase">
      <template v-if="serverName">
        {{ serverName }}
      </template>
      <template v-else>
        {{ $t("drop.drop") }}
      </template>
    </span>
  </div>
</template>

<script setup lang="ts">
const { serverName } = await $headwaterFetch("/api/v1");
</script>
