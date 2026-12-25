<template>
  <div class="p-4 pb-20">
    <h1 class="text-xl font-bold mb-4">Library</h1>
    <div
      class="flex flex-col items-center justify-center py-16 text-zinc-500"
    >
      <Squares2X2Icon class="h-16 w-16 mb-4" />
      <p class="text-lg">No games installed</p>
      <p class="text-sm mt-1">Games you install will appear here</p>
      <NuxtLink
        to="/store"
        class="mt-6 py-2 px-6 bg-blue-600 hover:bg-blue-500 rounded-lg font-medium transition-colors"
      >
        Browse Store
      </NuxtLink>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Squares2X2Icon } from "@heroicons/vue/24/outline";
</script>
