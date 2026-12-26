<template>
  <div class="min-h-screen bg-zinc-950 text-zinc-100">
    <NuxtPage />
    <BottomNavigation />
  </div>
</template>

<script setup lang="ts">
const { checkLaunchIntent, processNextDeepLink, startListening } =
  useDeepLink();
const { checkLaunchIntent: checkShareIntent, pendingCount: sharePendingCount } =
  useShareTarget();

let unlisten: (() => void) | null = null;

onMounted(async () => {
  // Start listening for real-time deep link events
  unlisten = await startListening();

  // Check if app was launched via a share intent (Android)
  const sharedApk = await checkShareIntent();
  if (sharedApk) {
    // Navigate to downloads page to show the shared APK confirmation
    const router = useRouter();
    await router.push("/downloads?share=" + sharedApk.id);
    return;
  }

  // Check if app was launched via a deep link intent (Android)
  const handled = await checkLaunchIntent();
  if (!handled) {
    // Process any pending deep links from the queue
    await processNextDeepLink();
  }
});

onUnmounted(() => {
  if (unlisten) {
    unlisten();
  }
});
</script>
