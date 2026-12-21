import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent, getResHeader } from "~/tests/helpers";
import postHandler from "./index.post";
import deleteHandler from "./index.delete";
import headHandler from "./index.head";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  writeWithPermissions: vi.fn(),
  deleteWithPermission: vi.fn(),
  checkPermission: vi.fn(),
  fetchHash: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/objects", () => ({
  default: {
    writeWithPermissions: mocks.writeWithPermissions,
    deleteWithPermission: mocks.deleteWithPermission,
    checkPermission: mocks.checkPermission,
    fetchHash: mocks.fetchHash,
  },
}));

describe("object management endpoints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  describe("POST /api/v1/object/[id]", () => {
    it("rejects with 400 when the id is missing", async () => {
      await expect(
        postHandler(makeEvent({ body: Buffer.from("data") })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("rejects with 400 when the body is empty", async () => {
      await expect(
        postHandler(makeEvent({ params: { id: "obj1" } })),
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    it("writes the object with the sanitized id", async () => {
      mocks.writeWithPermissions.mockResolvedValue(true);

      const result = await postHandler(
        makeEvent({
          params: { id: "obj/1.png" },
          body: Buffer.from("image-data"),
        }),
      );

      expect(result).toEqual({ success: true });
      // sanitize-filename strips the slash
      expect(mocks.writeWithPermissions).toHaveBeenCalledWith(
        "obj1.png",
        expect.any(Function),
        "user-1",
      );
    });
  });

  describe("DELETE /api/v1/object/[id]", () => {
    it("rejects with 400 when the id is missing", async () => {
      await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("deletes the object with permissions", async () => {
      mocks.deleteWithPermission.mockResolvedValue(true);

      const result = await deleteHandler(makeEvent({ params: { id: "obj1" } }));

      expect(result).toEqual({ success: true });
      expect(mocks.deleteWithPermission).toHaveBeenCalledWith("obj1", "user-1");
    });
  });

  describe("HEAD /api/v1/object/[id]", () => {
    it("rejects with 404 when the object is not accessible", async () => {
      mocks.checkPermission.mockResolvedValue(null);
      await expect(
        headHandler(makeEvent({ params: { id: "nope" } })),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("sets content type and etag headers", async () => {
      mocks.checkPermission.mockResolvedValue({ mime: "image/png" });
      mocks.fetchHash.mockResolvedValue("abc123");

      const event = makeEvent({ params: { id: "obj1" } });
      const result = await headHandler(event);

      expect(result).toBeNull();
      expect(getResHeader(event, "Content-Type")).toBe("image/png");
      expect(getResHeader(event, "ETag")).toBe("abc123");
      expect(event.node.res.statusCode).toBe(200);
    });

    it("returns 304 when the If-None-Match etag matches", async () => {
      mocks.checkPermission.mockResolvedValue({ mime: "image/png" });
      mocks.fetchHash.mockResolvedValue("abc123");

      const event = makeEvent({
        params: { id: "obj1" },
        headers: { "If-None-Match": "abc123" },
      });
      await headHandler(event);

      expect(event.node.res.statusCode).toBe(304);
    });

    it("does not return 304 for a mismatched etag", async () => {
      mocks.checkPermission.mockResolvedValue({ mime: "image/png" });
      mocks.fetchHash.mockResolvedValue("abc123");

      const event = makeEvent({
        params: { id: "obj1" },
        headers: { "If-None-Match": "different" },
      });
      await headHandler(event);

      expect(event.node.res.statusCode).toBe(200);
    });
  });
});
