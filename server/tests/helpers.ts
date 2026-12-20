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
  const resHeaders: Record<string, string> = {};
  const event = {
    path: options.path ?? "/",
    context: { params: options.params ?? {} },
    headers: new Headers(options.headers ?? {}),
    node: {
      req: { headers: options.headers ?? {} },
      res: {
        statusCode: 200,
        statusMessage: "",
        setHeader: (name: string, value: string) => {
          resHeaders[name.toLowerCase()] = value;
        },
        getHeader: (name: string) => resHeaders[name.toLowerCase()],
        getHeaders: () => ({ ...resHeaders }),
      },
    },
    __mockBody: options.body,
    __resHeaders: resHeaders,
  };
  return event as unknown as H3Event;
}

/** Reads a response header set via h3 setHeader on a mock event. */
export function getResHeader(event: H3Event, name: string): string | undefined {
  return (event as unknown as { __resHeaders: Record<string, string> })
    .__resHeaders[name.toLowerCase()];
}

/**
 * Creates a mock event pre-authorized for `defineClientEventHandler`:
 * the JWT auth header is set. Tests must still mock the certificate
 * authority (`~/server/plugins/ca`) and `jsonwebtoken`.
 */
export function makeClientEvent(options: {
  path?: string;
  params?: Record<string, string>;
  body?: unknown;
  headers?: Record<string, string>;
  clientId?: string;
  token?: string;
}): H3Event {
  const { clientId = "client-1", token = "token-1", ...rest } = options;
  return makeEvent({
    ...rest,
    headers: {
      authorization: `JWT ${clientId} ${token}`,
      ...(options.headers ?? {}),
    },
  });
}
