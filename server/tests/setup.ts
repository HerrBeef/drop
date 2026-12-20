import { vi } from "vitest";

// Mock Nuxt auto-imports that are unavailable in the test environment
(globalThis as Record<string, unknown>).useRuntimeConfig = vi.fn(() => ({
  headwaterVersion: "v0.0.0-test",
  gitRef: "test",
}));

(process.env as Record<string, string>).SESSION_SECRET =
  "test-secret-key-for-unit-tests-32bytes!";
(process.env as Record<string, string>).DATA = "/tmp/drop-test-data";
