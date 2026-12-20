import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  hasACL: vi.fn(),
  getItemRaw: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { hasACL: mocks.hasACL },
}));

// Nitro useStorage global
const mockUseStorage = vi.fn(() => ({
  getItemRaw: mocks.getItemRaw,
}));
(globalThis as Record<string, unknown>).useStorage = mockUseStorage;

describe("GET /api/v1/emoji/[codepoint]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasACL.mockResolvedValue(true);
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.hasACL.mockResolvedValue(false);
    await expect(
      handler(makeEvent({ params: { codepoint: "1f600" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the codepoint is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the emoji SVG with correct headers", async () => {
    const svg = Buffer.from("<svg></svg>");
    mocks.getItemRaw.mockResolvedValue(svg);

    const event = makeEvent({ params: { codepoint: "1f600" } });
    const result = await handler(event);

    expect(result).toEqual(svg);
    expect(mocks.getItemRaw).toHaveBeenCalledWith("1f600.svg");
    expect(getResHeader(event, "Content-Type")).toBe("image/svg+xml");
    expect(getResHeader(event, "Cache-Control")).toContain("max-age");
  });

  it("rejects with 404 when the emoji does not exist", async () => {
    mocks.getItemRaw.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { codepoint: "99999" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("uses the twemoji assets storage", async () => {
    mocks.getItemRaw.mockResolvedValue(Buffer.from("<svg/>"));
    await handler(makeEvent({ params: { codepoint: "1f600" } }));
    expect(mockUseStorage).toHaveBeenCalledWith("assets:twemoji");
  });
});
