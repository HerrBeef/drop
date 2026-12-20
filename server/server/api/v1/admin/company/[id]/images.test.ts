import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import iconHandler from "./icon.post";
import bannerHandler from "./banner.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  handleFileUpload: vi.fn(),
  companyFindUnique: vi.fn(),
  companyUpdateMany: vi.fn(),
  deleteAsSystem: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    company: {
      findUnique: mocks.companyFindUnique,
      updateMany: mocks.companyUpdateMany,
    },
  },
}));

vi.mock("~/server/internal/utils/handlefileupload", () => ({
  handleFileUpload: mocks.handleFileUpload,
}));

vi.mock("~/server/internal/objects", () => ({
  default: { deleteAsSystem: mocks.deleteAsSystem },
}));

describe.each([
  { name: "icon", handler: iconHandler, field: "mLogoObjectId" },
  { name: "banner", handler: bannerHandler, field: "mBannerObjectId" },
])("POST /api/v1/admin/company/[id]/$name", ({ handler, field }) => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      handler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 for an invalid company id", async () => {
    mocks.companyFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the upload fails", async () => {
    mocks.companyFindUnique.mockResolvedValue({ id: "c1" });
    mocks.handleFileUpload.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when no file was uploaded", async () => {
    mocks.companyFindUnique.mockResolvedValue({ id: "c1" });
    mocks.handleFileUpload.mockResolvedValue([[], {}, vi.fn(), vi.fn()]);
    await expect(
      handler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 and dumps when the update matches nothing", async () => {
    const dump = vi.fn();
    mocks.companyFindUnique.mockResolvedValue({ id: "c1" });
    mocks.handleFileUpload.mockResolvedValue([["img1"], {}, vi.fn(), dump]);
    mocks.deleteAsSystem.mockResolvedValue(undefined);
    mocks.companyUpdateMany.mockResolvedValue({ count: 0 });

    await expect(
      handler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(dump).toHaveBeenCalled();
  });

  it("replaces the old object and stores the new image id", async () => {
    const pull = vi.fn();
    mocks.companyFindUnique.mockResolvedValue({
      id: "c1",
      [field]: "old-img",
    });
    mocks.handleFileUpload.mockResolvedValue([["img1"], {}, pull, vi.fn()]);
    mocks.deleteAsSystem.mockResolvedValue(undefined);
    mocks.companyUpdateMany.mockResolvedValue({ count: 1 });

    const result = await handler(makeEvent({ params: { id: "c1" } }));

    expect(result).toEqual({ id: "img1" });
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("old-img");
    expect(mocks.companyUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "c1" },
        data: { [field]: "img1" },
      }),
    );
    expect(pull).toHaveBeenCalled();
  });
});
