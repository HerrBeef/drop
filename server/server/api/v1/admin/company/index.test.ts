import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  companyFindMany: vi.fn(),
  companyFindUnique: vi.fn(),
  companyDeleteMany: vi.fn(),
  gameFindMany: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    company: {
      findMany: mocks.companyFindMany,
      findUnique: mocks.companyFindUnique,
      deleteMany: mocks.companyDeleteMany,
    },
    game: { findMany: mocks.gameFindMany },
  },
}));

describe("GET /api/v1/admin/company", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns all companies", async () => {
    const companies = [{ id: "c1", mName: "Acme" }];
    mocks.companyFindMany.mockResolvedValue(companies);
    expect(await listHandler(makeEvent({}))).toEqual(companies);
  });
});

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

  it("returns the company with flattened game ids and related games", async () => {
    mocks.companyFindUnique.mockResolvedValue({
      id: "c1",
      mName: "Acme",
      developed: [{ id: "g1" }],
      published: [{ id: "g2" }],
    });
    mocks.gameFindMany.mockResolvedValue([{ id: "g1" }, { id: "g2" }]);

    const result = await getHandler(makeEvent({ params: { id: "c1" } }));

    expect(result.company.developed).toEqual(["g1"]);
    expect(result.company.published).toEqual(["g2"]);
    expect(result.games).toEqual([{ id: "g1" }, { id: "g2" }]);
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyFindUnique.mockResolvedValue(null);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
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

  it("deletes the company", async () => {
    mocks.companyDeleteMany.mockResolvedValue({ count: 1 });
    await deleteHandler(makeEvent({ params: { id: "c1" } }));
    expect(mocks.companyDeleteMany).toHaveBeenCalledWith({
      where: { id: "c1" },
    });
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
