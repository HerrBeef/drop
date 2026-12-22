<template>
  <template v-if="!mLogoObjectId">
    <HeadwaterLogo />
  </template>
  <template v-else>
    <img :src="useObject(mLogoObjectId)" :alt="`${serverName} logo`" />
  </template>
</template>

<script setup lang="ts">
const { serverName, mLogoObjectId } = await $headwaterFetch("/api/v1");
</script>
