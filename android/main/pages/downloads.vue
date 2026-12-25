<template>
  <div class="p-4 pb-20">
    <h1 class="text-xl font-bold mb-4">Downloads</h1>
    <div class="flex flex-col items-center justify-center py-16 text-zinc-500">
      <ArrowDownTrayIcon class="h-16 w-16 mb-4" />
      <p class="text-lg">No active downloads</p>
      <p class="text-sm mt-1">Download progress will appear here</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ArrowDownTrayIcon } from "@heroicons/vue/24/outline";
</script>
