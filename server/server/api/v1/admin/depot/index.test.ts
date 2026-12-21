import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  depotFindMany: vi.fn(),
  depotCreate: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    depot: {
      findMany: mocks.depotFindMany,
      create: mocks.depotCreate,
    },
  },
}));

describe("GET /api/v1/admin/depot", () => {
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

  it("returns all depots", async () => {
    const depots = [{ id: "d1", endpoint: "https://depot.example.com" }];
    mocks.depotFindMany.mockResolvedValue(depots);
    expect(await listHandler(makeEvent({}))).toEqual(depots);
  });
});

describe("POST /api/v1/admin/depot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: { endpoint: "https://x.com" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a depot", async () => {
    const depot = { id: "d1", endpoint: "https://depot.example.com" };
    mocks.depotCreate.mockResolvedValue(depot);

    const result = await createHandler(
      makeEvent({ body: { endpoint: "https://depot.example.com" } }),
    );

    expect(result).toEqual(depot);
    expect(mocks.depotCreate).toHaveBeenCalledWith({
      data: { endpoint: "https://depot.example.com" },
    });
  });

  it("rejects with 400 when the endpoint is missing", async () => {
    await expect(createHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
