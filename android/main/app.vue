<template>
  <div class="min-h-screen bg-zinc-950 text-zinc-100">
    <NuxtPage />
    <BottomNavigation />
  </div>
</template>

<script setup lang="ts">
const { checkLaunchIntent, processNextDeepLink } = useDeepLink();

onMounted(async () => {
  // Check if app was launched via a deep link intent (Android)
  const handled = await checkLaunchIntent();
  if (!handled) {
    // Process any pending deep links from the queue
    await processNextDeepLink();
  }
});
</script>
