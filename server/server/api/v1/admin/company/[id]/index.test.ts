import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import getHandler from "./index.get";
import deleteHandler from "./index.delete";
import patchHandler from "./index.patch";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  companyFindUnique: vi.fn(),
  companyDeleteMany: vi.fn(),
  companyUpdateManyAndReturn: vi.fn(),
  gameFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    company: {
      findUnique: mocks.companyFindUnique,
      deleteMany: mocks.companyDeleteMany,
      updateManyAndReturn: mocks.companyUpdateManyAndReturn,
    },
    game: { findMany: mocks.gameFindMany },
  },
}));

describe("GET /api/v1/admin/company/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      getHandler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns the company with flattened game ids and related games", async () => {
    mocks.companyFindUnique.mockResolvedValue({
      id: "c1",
      name: "Acme",
      developed: [{ id: "g1" }, { id: "g2" }],
      published: [{ id: "g3" }],
    });
    const games = [{ id: "g1" }, { id: "g2" }, { id: "g3" }];
    mocks.gameFindMany.mockResolvedValue(games);

    const result = await getHandler(makeEvent({ params: { id: "c1" } }));

    expect(result.company).toEqual({
      id: "c1",
      name: "Acme",
      developed: ["g1", "g2"],
      published: ["g3"],
    });
    expect(result.games).toEqual(games);
  });
});

describe("DELETE /api/v1/admin/company/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("deletes the company", async () => {
    mocks.companyDeleteMany.mockResolvedValue({ count: 1 });
    await deleteHandler(makeEvent({ params: { id: "c1" } }));
    expect(mocks.companyDeleteMany).toHaveBeenCalledWith({
      where: { id: "c1" },
    });
  });
});

describe("PATCH /api/v1/admin/company/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      patchHandler(makeEvent({ params: { id: "c1" }, body: { name: "New" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("updates the company, stripping id from the body", async () => {
    const updated = { id: "c1", name: "New" };
    mocks.companyUpdateManyAndReturn.mockResolvedValue([updated]);

    const result = await patchHandler(
      makeEvent({
        params: { id: "c1" },
        body: { id: "evil", name: "New" },
      }),
    );

    expect(result).toEqual(updated);
    expect(mocks.companyUpdateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "c1" },
        data: { name: "New" },
      }),
    );
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyUpdateManyAndReturn.mockResolvedValue([]);
    await expect(
      patchHandler(
        makeEvent({ params: { id: "nope" }, body: { name: "New" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
