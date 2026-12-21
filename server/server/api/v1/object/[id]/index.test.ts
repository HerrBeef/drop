import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  checkPermission: vi.fn(),
  fetchHash: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/objects", () => ({
  default: {
    checkPermission: mocks.checkPermission,
    fetchHash: mocks.fetchHash,
    fetch: mocks.fetch,
  },
}));

describe("GET /api/v1/object/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.checkPermission.mockResolvedValue({ mime: "image/png" });
    mocks.fetchHash.mockResolvedValue("hash-abc");
    mocks.fetch.mockResolvedValue(Buffer.from("image-data"));
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 404 when the user lacks permission", async () => {
    mocks.checkPermission.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "obj-1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns the object source for an allowed user", async () => {
    const result = await handler(makeEvent({ params: { id: "obj-1" } }));

    expect(result).toEqual(Buffer.from("image-data"));
    expect(mocks.checkPermission).toHaveBeenCalledWith("obj-1", "user-1");
  });

  it("returns 304 when the ETag matches If-None-Match", async () => {
    const event = makeEvent({
      params: { id: "obj-1" },
      headers: { "If-None-Match": "hash-abc" },
    });

    const result = await handler(event);

    expect(result).toBeNull();
    expect(event.node.res.statusCode).toBe(304);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("fetches the object when the ETag does not match", async () => {
    const event = makeEvent({
      params: { id: "obj-1" },
      headers: { "If-None-Match": "different-hash" },
    });

    const result = await handler(event);

    expect(result).toEqual(Buffer.from("image-data"));
    expect(mocks.fetch).toHaveBeenCalledWith("obj-1");
  });

  it("sets caching and content-type headers", async () => {
    const event = makeEvent({ params: { id: "obj-1" } });

    await handler(event);

    expect(getResHeader(event, "ETag")).toBe("hash-abc");
    expect(getResHeader(event, "Content-Type")).toBe("image/png");
    expect(getResHeader(event, "Cache-Control")).toContain("immutable");
  });

  it("rejects with 404 when the object source is missing", async () => {
    mocks.fetch.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "obj-1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("sanitises the object id to prevent path traversal", async () => {
    await handler(makeEvent({ params: { id: "../../etc/passwd" } }));

    // sanitize-filename strips path separators so the id cannot traverse
    const calledWith = mocks.checkPermission.mock.calls[0][0] as string;
    expect(calledWith).not.toContain("/");
    expect(calledWith).not.toContain("\\");
  });
});
