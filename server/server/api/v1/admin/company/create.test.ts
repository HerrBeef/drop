import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  companyCreate: vi.fn(),
  register: vi.fn(),
  pull: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    company: { create: mocks.companyCreate },
  },
}));

vi.mock("~/server/internal/objects/transactional", () => ({
  ObjectTransactionalHandler: class {
    new() {
      return [mocks.register, mocks.pull, vi.fn()];
    }
  },
}));

describe("POST /api/v1/admin/company", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.register
      .mockReturnValueOnce("logo-id")
      .mockReturnValueOnce("banner-id");
    mocks.pull.mockResolvedValue(undefined);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      handler(
        makeEvent({
          body: {
            name: "Acme",
            description: "Desc",
            website: "https://acme.example",
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      handler(makeEvent({ body: { name: "Acme" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates a company with generated icon and banner", async () => {
    const company = { id: "c1", mName: "Acme" };
    mocks.companyCreate.mockResolvedValue(company);

    const result = await handler(
      makeEvent({
        body: {
          name: "Acme",
          description: "Desc",
          website: "https://acme.example",
        },
      }),
    );

    expect(result).toEqual(company);
    expect(mocks.register).toHaveBeenCalledTimes(2);
    expect(mocks.companyCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        metadataSource: "Manual",
        mName: "Acme",
        mShortDescription: "Desc",
        mLogoObjectId: "logo-id",
        mBannerObjectId: "banner-id",
        mWebsite: "https://acme.example",
      }),
    });
    expect(mocks.pull).toHaveBeenCalled();
  });
});
