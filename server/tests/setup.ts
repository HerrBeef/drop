import { vi } from "vitest";
import {
  createError,
  defineEventHandler,
  getQuery,
  getRouterParam,
  getRouterParams,
} from "h3";

// Mock Nuxt auto-imports that are unavailable in the test environment
(globalThis as Record<string, unknown>).useRuntimeConfig = vi.fn(() => ({
  headwaterVersion: "v0.0.0-test",
  gitRef: "test",
}));

// Nitro/h3 auto-imports used by API endpoints. Use the real h3
// implementations where possible so endpoint tests exercise real behavior.
(globalThis as Record<string, unknown>).defineEventHandler = defineEventHandler;
(globalThis as Record<string, unknown>).createError = createError;
(globalThis as Record<string, unknown>).getQuery = getQuery;
(globalThis as Record<string, unknown>).getRouterParam = getRouterParam;
(globalThis as Record<string, unknown>).getRouterParams = getRouterParams;

// readBody reads from the request stream, which mock events don't have.
// Tests set the body via makeEvent({ body }) — this returns event.__mockBody.
(globalThis as Record<string, unknown>).readBody = vi.fn(
  async (event: { __mockBody?: unknown }) => event?.__mockBody,
);

// @intlify/h3 useTranslation — return a pass-through translator that
// echoes the key so assertions can check which message was used.
(globalThis as Record<string, unknown>).useTranslation = vi.fn(
  async () => (key: string) => key,
);

(process.env as Record<string, string>).SESSION_SECRET =
  "test-secret-key-for-unit-tests-32bytes!";
(process.env as Record<string, string>).DATA = "/tmp/drop-test-data";
