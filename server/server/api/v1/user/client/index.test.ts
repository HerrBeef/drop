import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import revokeHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  clientFindMany: vi.fn(),
  removeClient: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { client: { findMany: mocks.clientFindMany } },
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: { removeClient: mocks.removeClient },
}));

describe("GET /api/v1/user/client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(listHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's clients", async () => {
    const clients = [{ id: "client-1", name: "My PC" }];
    mocks.clientFindMany.mockResolvedValue(clients);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(clients);
    expect(mocks.clientFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
  });

  it("returns an empty array when no clients are registered", async () => {
    mocks.clientFindMany.mockResolvedValue([]);
    expect(await listHandler(makeEvent({}))).toEqual([]);
  });
});

describe("DELETE /api/v1/user/client/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      revokeHandler(makeEvent({ params: { id: "client-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.removeClient).not.toHaveBeenCalled();
  });

  it("rejects with 400 when the client id is missing", async () => {
    await expect(revokeHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("revokes the client", async () => {
    mocks.removeClient.mockResolvedValue(undefined);

    await revokeHandler(makeEvent({ params: { id: "client-1" } }));

    expect(mocks.removeClient).toHaveBeenCalledWith("client-1");
  });
});
