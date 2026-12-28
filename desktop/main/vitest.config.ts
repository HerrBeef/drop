import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      "~": fileURLToPath(new URL(".", import.meta.url)),
      "@@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    include: [
      "composables/**/*.test.ts",
      "utils/**/*.test.ts",
      "components/**/*.test.ts",
    ],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    passWithNoTests: true,
  },
});
