import type { H3Event } from "h3";

/**
 * Creates a minimal mock H3Event for endpoint tests.
 *
 * - `path` feeds the real h3 `getQuery()` (query string is parsed from it)
 * - `context.params` feeds the real h3 `getRouterParam()`
 * - `body` is returned by the globally mocked `readBody()`
 * - `headers` is a real Headers instance for ACL/token parsing
 */
export function makeEvent(options: {
  path?: string;
  params?: Record<string, string>;
  body?: unknown;
  headers?: Record<string, string>;
}): H3Event {
  const event = {
    path: options.path ?? "/",
    context: { params: options.params ?? {} },
    headers: new Headers(options.headers ?? {}),
    node: { req: { headers: options.headers ?? {} } },
    __mockBody: options.body,
  };
  return event as unknown as H3Event;
}
