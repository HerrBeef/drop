import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  test: {
    include: ["composables/**/*.test.ts", "components/**/*.test.ts"],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    passWithNoTests: true,
  },
});
