import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  handleFileUpload: vi.fn(),
  newsCreate: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/utils/handlefileupload", () => ({
  handleFileUpload: mocks.handleFileUpload,
}));

vi.mock("~/server/internal/news", () => ({
  default: { create: mocks.newsCreate },
}));

const multipartBody = [{ name: "image", data: Buffer.from("img") }];

describe("POST /api/v1/admin/news", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      handler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the request is not multipart", async () => {
    await expect(
      handler(makeEvent({ body: { not: "multipart" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the upload fails", async () => {
    mocks.handleFileUpload.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when required fields are missing", async () => {
    mocks.handleFileUpload.mockResolvedValue([
      [],
      { title: "Only title" },
      vi.fn(),
      vi.fn(),
    ]);
    await expect(
      handler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when tags is not a JSON array", async () => {
    mocks.handleFileUpload.mockResolvedValue([
      [],
      {
        title: "T",
        description: "D",
        content: "C",
        tags: '"not-an-array"',
      },
      vi.fn(),
      vi.fn(),
    ]);
    await expect(
      handler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates the article with parsed tags and image", async () => {
    const pull = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      ["img1"],
      {
        title: "T",
        description: "D",
        content: "C",
        tags: '["a","b"]',
      },
      pull,
      vi.fn(),
    ]);
    const article = { id: "n1", title: "T" };
    mocks.newsCreate.mockResolvedValue(article);

    const result = await handler(makeEvent({ body: multipartBody }));

    expect(result).toEqual(article);
    expect(mocks.newsCreate).toHaveBeenCalledWith({
      title: "T",
      description: "D",
      content: "C",
      tags: ["a", "b"],
      imageObjectId: "img1",
      authorId: "system",
    });
    expect(pull).toHaveBeenCalled();
  });

  it("creates the article without an image when none was uploaded", async () => {
    mocks.handleFileUpload.mockResolvedValue([
      [],
      { title: "T", description: "D", content: "C" },
      vi.fn(),
      vi.fn(),
    ]);
    mocks.newsCreate.mockResolvedValue({ id: "n1" });

    await handler(makeEvent({ body: multipartBody }));

    expect(mocks.newsCreate).toHaveBeenCalledWith(
      expect.not.objectContaining({ imageObjectId: expect.anything() }),
    );
  });
});
