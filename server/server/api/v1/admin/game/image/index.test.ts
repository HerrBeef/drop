import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import postHandler from "./index.post";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  handleFileUpload: vi.fn(),
  gameCount: vi.fn(),
  gameFindUnique: vi.fn(),
  gameUpdateManyAndReturn: vi.fn(),
  deleteAsSystem: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      count: mocks.gameCount,
      findUnique: mocks.gameFindUnique,
      updateManyAndReturn: mocks.gameUpdateManyAndReturn,
    },
  },
}));

vi.mock("~/server/internal/utils/handlefileupload", () => ({
  handleFileUpload: mocks.handleFileUpload,
}));

vi.mock("~/server/internal/objects", () => ({
  default: { deleteAsSystem: mocks.deleteAsSystem },
}));

const multipartBody = [{ name: "file", data: Buffer.from("img") }];

describe("POST /api/v1/admin/game/image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      postHandler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the request is not multipart form data", async () => {
    await expect(
      postHandler(makeEvent({ body: { not: "multipart" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the upload fails", async () => {
    mocks.handleFileUpload.mockResolvedValue(null);
    await expect(
      postHandler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 and dumps when no file was uploaded", async () => {
    const dump = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([[], { id: "g1" }, vi.fn(), dump]);

    await expect(
      postHandler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(dump).toHaveBeenCalled();
  });

  it("rejects with 400 when no game ID is attached", async () => {
    const dump = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([["img1"], {}, vi.fn(), dump]);

    await expect(
      postHandler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 and dumps for an invalid game ID", async () => {
    const dump = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      ["img1"],
      { id: "nope" },
      vi.fn(),
      dump,
    ]);
    mocks.gameCount.mockResolvedValue(0);

    await expect(
      postHandler(makeEvent({ body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(dump).toHaveBeenCalled();
  });

  it("appends the image ids to the game and pulls the upload", async () => {
    const pull = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      ["img1", "img2"],
      { id: "g1" },
      pull,
      vi.fn(),
    ]);
    mocks.gameCount.mockResolvedValue(1);
    const updated = { id: "g1", mImageLibraryObjectIds: ["img1", "img2"] };
    mocks.gameUpdateManyAndReturn.mockResolvedValue([updated]);

    const result = await postHandler(makeEvent({ body: multipartBody }));

    expect(result).toEqual(updated);
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: { mImageLibraryObjectIds: { push: ["img1", "img2"] } },
      }),
    );
    expect(pull).toHaveBeenCalled();
  });
});

describe("DELETE /api/v1/admin/game/image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ body: { gameId: "g1", imageId: "img1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      deleteHandler(makeEvent({ body: { gameId: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an invalid game ID", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      deleteHandler(makeEvent({ body: { gameId: "nope", imageId: "img1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the image is not in the library", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      mBannerObjectId: "img2",
      mImageLibraryObjectIds: ["img2"],
      mCoverObjectId: "img2",
    });
    await expect(
      deleteHandler(makeEvent({ body: { gameId: "g1", imageId: "img1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("removes the image and deletes the underlying object", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      mBannerObjectId: "img2",
      mImageLibraryObjectIds: ["img1", "img2"],
      mCoverObjectId: "img2",
    });
    mocks.deleteAsSystem.mockResolvedValue(undefined);
    const updated = {
      mBannerObjectId: "img2",
      mImageLibraryObjectIds: ["img2"],
      mCoverObjectId: "img2",
    };
    mocks.gameUpdateManyAndReturn.mockResolvedValue([updated]);

    const result = await deleteHandler(
      makeEvent({ body: { gameId: "g1", imageId: "img1" } }),
    );

    expect(result).toEqual(updated);
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("img1");
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ mImageLibraryObjectIds: ["img2"] }),
      }),
    );
  });

  it("reassigns banner and cover when they pointed to the deleted image", async () => {
    mocks.gameFindUnique.mockResolvedValue({
      mBannerObjectId: "img1",
      mImageLibraryObjectIds: ["img1", "img2"],
      mCoverObjectId: "img1",
    });
    mocks.deleteAsSystem.mockResolvedValue(undefined);
    mocks.gameUpdateManyAndReturn.mockResolvedValue([
      {
        mBannerObjectId: "img2",
        mImageLibraryObjectIds: ["img2"],
        mCoverObjectId: "img2",
      },
    ]);

    await deleteHandler(makeEvent({ body: { gameId: "g1", imageId: "img1" } }));

    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mBannerObjectId: "img2",
          mCoverObjectId: "img2",
        }),
      }),
    );
  });
});
