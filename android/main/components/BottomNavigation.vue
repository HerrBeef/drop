<template>
  <nav
    class="fixed bottom-0 left-0 right-0 z-50 border-t border-zinc-800 bg-zinc-900 pb-safe"
  >
    <div class="flex items-center justify-around h-16">
      <NuxtLink
        v-for="item in navItems"
        :key="item.path"
        :to="item.path"
        class="flex flex-col items-center justify-center flex-1 h-full gap-1 text-xs transition-colors"
        :class="
          isActive(item.path)
            ? 'text-blue-500'
            : 'text-zinc-400 hover:text-zinc-200'
        "
      >
        <component :is="item.icon" class="h-6 w-6" />
        <span>{{ item.label }}</span>
      </NuxtLink>
    </div>
  </nav>
</template>

<script setup lang="ts">
import {
  HomeIcon,
  Squares2X2Icon,
  ArrowDownTrayIcon,
  Cog6ToothIcon,
  BuildingStorefrontIcon,
  CubeIcon,
} from "@heroicons/vue/24/outline";

const route = useRoute();

const navItems = [
  { path: "/", label: "Home", icon: HomeIcon },
  { path: "/library", label: "Games", icon: Squares2X2Icon },
  { path: "/apps", label: "Apps", icon: CubeIcon },
  { path: "/store", label: "Store", icon: BuildingStorefrontIcon },
  { path: "/downloads", label: "Downloads", icon: ArrowDownTrayIcon },
  { path: "/settings", label: "Settings", icon: Cog6ToothIcon },
];

function isActive(path: string): boolean {
  if (path === "/") return route.path === "/";
  return route.path.startsWith(path);
}
</script>
