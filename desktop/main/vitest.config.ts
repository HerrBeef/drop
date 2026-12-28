import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [
    vue(),
    {
      name: "mock-assets",
      enforce: "pre",
      resolveId(id) {
        if (id.endsWith(".png") || id.endsWith(".jpg") || id.endsWith(".svg") || id.endsWith(".css")) {
          return "\0mock-asset";
        }
        return null;
      },
      load(id) {
        if (id === "\0mock-asset") {
          return "export default 'mock-asset'";
        }
        return null;
      },
    },
  ],
  resolve: {
    alias: {
      "~": fileURLToPath(new URL(".", import.meta.url)),
      "@@": fileURLToPath(new URL(".", import.meta.url)),
      "@": fileURLToPath(new URL(".", import.meta.url)),
      "#imports": fileURLToPath(new URL("./tests/imports-mock.ts", import.meta.url)),
    },
  },
  test: {
    include: [
      "composables/**/*.test.ts",
      "utils/**/*.test.ts",
      "components/**/*.test.ts",
      "pages/**/*.test.ts",
      "layouts/**/*.test.ts",
      "*.test.ts",
    ],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    passWithNoTests: true,
  },
});
