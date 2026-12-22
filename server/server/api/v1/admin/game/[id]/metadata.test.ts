import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./metadata.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  handleFileUpload: vi.fn(),
  gameUpdateManyAndReturn: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { updateManyAndReturn: mocks.gameUpdateManyAndReturn },
  },
}));

vi.mock("~/server/internal/utils/handlefileupload", () => ({
  handleFileUpload: mocks.handleFileUpload,
}));

const multipartBody = [{ name: "file", data: Buffer.from("img") }];

describe("POST /api/v1/admin/game/[id]/metadata", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      handler(makeEvent({ params: { id: "g1" }, body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the request is not multipart form data", async () => {
    await expect(
      handler(makeEvent({ params: { id: "g1" }, body: { not: "multipart" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the upload fails", async () => {
    mocks.handleFileUpload.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "g1" }, body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("updates name, description and icon, then pulls the upload", async () => {
    const pull = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      ["icon1"],
      { name: "New Name", description: "New Desc" },
      pull,
      vi.fn(),
    ]);
    const updated = { id: "g1", mName: "New Name" };
    mocks.gameUpdateManyAndReturn.mockResolvedValue([updated]);

    const result = await handler(
      makeEvent({ params: { id: "g1" }, body: multipartBody }),
    );

    expect(result).toEqual(updated);
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: {
          mName: "New Name",
          mShortDescription: "New Desc",
          mIconObjectId: "icon1",
        },
      }),
    );
    expect(pull).toHaveBeenCalled();
  });

  it("dumps the upload and omits the icon when no file was uploaded", async () => {
    const dump = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      [],
      { name: "New Name", description: undefined },
      vi.fn(),
      dump,
    ]);
    mocks.gameUpdateManyAndReturn.mockResolvedValue([{ id: "g1" }]);

    await handler(makeEvent({ params: { id: "g1" }, body: multipartBody }));

    expect(dump).toHaveBeenCalled();
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { mName: "New Name" },
      }),
    );
  });

  it("updates edition when provided", async () => {
    const pull = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([
      ["icon1"],
      {
        name: "New Name",
        edition: "Game of the Year",
        description: "New Desc",
      },
      pull,
      vi.fn(),
    ]);
    const updated = {
      id: "g1",
      mName: "New Name",
      mEdition: "Game of the Year",
    };
    mocks.gameUpdateManyAndReturn.mockResolvedValue([updated]);

    const result = await handler(
      makeEvent({ params: { id: "g1" }, body: multipartBody }),
    );

    expect(result).toEqual(updated);
    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: {
          mName: "New Name",
          mEdition: "Game of the Year",
          mShortDescription: "New Desc",
          mIconObjectId: "icon1",
        },
      }),
    );
  });

  it("clears edition when empty string is provided", async () => {
    mocks.handleFileUpload.mockResolvedValue([
      [],
      { name: "New Name", edition: "", description: undefined },
      vi.fn(),
      vi.fn(),
    ]);
    mocks.gameUpdateManyAndReturn.mockResolvedValue([{ id: "g1" }]);

    await handler(makeEvent({ params: { id: "g1" }, body: multipartBody }));

    expect(mocks.gameUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { mName: "New Name", mEdition: null },
      }),
    );
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.handleFileUpload.mockResolvedValue([
      [],
      { name: "Name" },
      vi.fn(),
      vi.fn(),
    ]);
    mocks.gameUpdateManyAndReturn.mockResolvedValue([]);

    await expect(
      handler(makeEvent({ params: { id: "nope" }, body: multipartBody })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
