import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL(".", import.meta.url)),
      "@@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    include: ["composables/**/*.test.ts", "utils/**/*.test.ts"],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    passWithNoTests: true,
  },
});
