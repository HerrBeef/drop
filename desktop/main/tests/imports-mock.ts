// Mock for Nuxt's #imports alias
// Re-exports globals that are set up in tests/setup.ts
import { ref, computed, watch, onMounted, onUnmounted } from "vue";

export { ref, computed, watch, onMounted, onUnmounted };

export const useRouter = () => (globalThis as Record<string, unknown>).useRouter?.();
export const useRoute = () => (globalThis as Record<string, unknown>).useRoute?.();
export const useState = (key: string, init?: () => unknown) =>
  (globalThis as Record<string, unknown>).useState?.(key, init);
export const useAppState = () =>
  (globalThis as Record<string, unknown>).useAppState?.();
export const createError = (opts: unknown) =>
  (globalThis as Record<string, unknown>).createError?.(opts);
export const definePageMeta = (meta: unknown) =>
  (globalThis as Record<string, unknown>).definePageMeta?.(meta);
export const useHead = (opts: unknown) =>
  (globalThis as Record<string, unknown>).useHead?.(opts);
