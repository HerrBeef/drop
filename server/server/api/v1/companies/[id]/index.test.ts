import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  companyFindUnique: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { company: { findUnique: mocks.companyFindUnique } },
}));

describe("GET /api/v1/companies/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "c1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the company", async () => {
    const company = { id: "c1", mName: "Acme Studios" };
    mocks.companyFindUnique.mockResolvedValue(company);

    const result = await handler(makeEvent({ params: { id: "c1" } }));

    expect(result).toEqual({ company });
  });

  it("rejects with 404 when the company does not exist", async () => {
    mocks.companyFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
