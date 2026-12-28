import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["composables/**/*.test.ts", "components/**/*.test.ts"],
    environment: "node",
    passWithNoTests: true,
  },
});
