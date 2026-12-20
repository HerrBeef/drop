import { vi } from "vitest";
import {
  createError,
  defineEventHandler,
  getQuery,
  getRouterParam,
  getRouterParams,
  setHeader,
  setResponseStatus,
  sendRedirect,
  getHeader,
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
(globalThis as Record<string, unknown>).setHeader = setHeader;
(globalThis as Record<string, unknown>).setResponseHeader = setHeader;
(globalThis as Record<string, unknown>).setResponseStatus = setResponseStatus;
(globalThis as Record<string, unknown>).sendRedirect = sendRedirect;
(globalThis as Record<string, unknown>).getHeader = getHeader;

// h3's real readValidatedBody reads from the request stream via its internal
// readBody, bypassing our global readBody mock. Re-implement it against the
// mock body so endpoint validation logic is still exercised for real.
(globalThis as Record<string, unknown>).readValidatedBody = vi.fn(
  async (
    event: { __mockBody?: unknown },
    validate: (data: unknown) => unknown,
  ) => {
    try {
      return await validate(event?.__mockBody);
    } catch (e) {
      throw createError({
        statusCode: 400,
        statusMessage: e instanceof Error ? e.message : "Invalid body",
      });
    }
  },
);

// Nitro macro — no-op in tests
(globalThis as Record<string, unknown>).defineRouteMeta = vi.fn();

// crossws WebSocket handlers — return the hooks object so tests can
// invoke open/message/close directly with a mock peer.
(globalThis as Record<string, unknown>).defineWebSocketHandler = (
  hooks: unknown,
) => hooks;

// readRawBody/readFormData read from the request stream, which mock events
// don't have. Tests set the body via makeEvent({ body }).
(globalThis as Record<string, unknown>).readRawBody = vi.fn(
  async (event: { __mockBody?: unknown }) => event?.__mockBody,
);
(globalThis as Record<string, unknown>).readFormData = vi.fn(
  async (event: { __mockBody?: unknown }) => {
    const body = event?.__mockBody;
    if (body instanceof FormData) return body;
    const form = new FormData();
    if (body && typeof body === "object") {
      for (const [k, v] of Object.entries(body)) {
        form.append(k, String(v));
      }
    }
    return form;
  },
);

// Multipart form data — tests provide an array of { name, data, filename?, type? }
(globalThis as Record<string, unknown>).readMultipartFormData = vi.fn(
  async (event: { __mockBody?: unknown }) => {
    const body = event?.__mockBody;
    return Array.isArray(body) ? body : undefined;
  },
);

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
