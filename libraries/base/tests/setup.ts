import { vi } from "vitest";
import { ref } from "vue";

// localStorage mock for Node environment
const localStorageStore = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => localStorageStore.get(key) ?? null,
  setItem: (key: string, value: string) => localStorageStore.set(key, value),
  removeItem: (key: string) => localStorageStore.delete(key),
  clear: () => localStorageStore.clear(),
  get length() {
    return localStorageStore.size;
  },
  key: (index: number) => Array.from(localStorageStore.keys())[index] ?? null,
});

// Nuxt auto-import mocks — use vi.stubGlobal so they propagate to module scope
const stateStore = new Map<string, ReturnType<typeof ref>>();

vi.stubGlobal(
  "useState",
  vi.fn((key: string, init?: () => unknown) => {
    if (!stateStore.has(key)) {
      stateStore.set(key, ref(init ? init() : undefined));
    }
    return stateStore.get(key);
  }),
);

vi.stubGlobal(
  "useRouter",
  vi.fn(() => ({
    push: vi.fn(),
    afterEach: vi.fn(),
  })),
);

vi.stubGlobal(
  "useRoute",
  vi.fn(() => ({
    fullPath: "/",
  })),
);

vi.stubGlobal(
  "createError",
  vi.fn(
    (opts: { statusCode: number; statusMessage: string; fatal?: boolean }) => {
      const err = new Error(opts.statusMessage) as Error & {
        statusCode: number;
        fatal?: boolean;
      };
      err.statusCode = opts.statusCode;
      err.fatal = opts.fatal;
      return err;
    },
  ),
);

// Reset state between tests
export function resetMockState() {
  stateStore.clear();
  localStorageStore.clear();
}
