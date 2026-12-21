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
    include: [
      "server/**/*.test.ts",
      "tests/**/*.test.ts",
      "utils/**/*.test.ts",
    ],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["server/**/*.ts"],
      exclude: [
        "server/**/*.d.ts",
        "server/**/*.test.ts",
        "server/proto/**",
        "server/prisma/**",
      ],
    },
  },
});
