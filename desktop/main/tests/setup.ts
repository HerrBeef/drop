import { vi } from "vitest";
import { ref, computed, watch, onMounted, onUnmounted } from "vue";

// window mock for Node environment (some code checks typeof window)
(globalThis as Record<string, unknown>).window = globalThis;

// localStorage mock for Node environment
const localStorageStore = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (key: string) => localStorageStore.get(key) ?? null,
  setItem: (key: string, value: string) => localStorageStore.set(key, value),
  removeItem: (key: string) => localStorageStore.delete(key),
  clear: () => localStorageStore.clear(),
  get length() {
    return localStorageStore.size;
  },
  key: (index: number) => Array.from(localStorageStore.keys())[index] ?? null,
};

// Nuxt auto-import mocks
const stateStore = new Map<string, ReturnType<typeof ref>>();

(globalThis as Record<string, unknown>).useState = vi.fn(
  (key: string, init?: () => unknown) => {
    if (!stateStore.has(key)) {
      stateStore.set(key, ref(init ? init() : undefined));
    }
    return stateStore.get(key);
  },
);

(globalThis as Record<string, unknown>).ref = ref;
(globalThis as Record<string, unknown>).computed = computed;
(globalThis as Record<string, unknown>).watch = watch;
(globalThis as Record<string, unknown>).onMounted = onMounted;
(globalThis as Record<string, unknown>).onUnmounted = onUnmounted;

(globalThis as Record<string, unknown>).useRouter = vi.fn(() => ({
  push: vi.fn(),
  afterEach: vi.fn(),
}));

(globalThis as Record<string, unknown>).useRoute = vi.fn(() => ({
  fullPath: "/",
}));

(globalThis as Record<string, unknown>).createError = vi.fn(
  (opts: { statusCode: number; statusMessage: string; fatal?: boolean }) => {
    const err = new Error(opts.statusMessage) as Error & {
      statusCode: number;
      fatal?: boolean;
    };
    err.statusCode = opts.statusCode;
    err.fatal = opts.fatal;
    return err;
  },
);

// Reset state between tests
export function resetMockState() {
  stateStore.clear();
  localStorageStore.clear();
}
