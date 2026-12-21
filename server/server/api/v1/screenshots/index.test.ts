import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import getHandler from "./[id]/index.get";
import deleteHandler from "./[id]/index.delete";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  getUserAll: vi.fn(),
  get: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/screenshots", () => ({
  default: {
    getUserAll: mocks.getUserAll,
    get: mocks.get,
    delete: mocks.delete,
  },
}));

describe("GET /api/v1/screenshots", () => {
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

  it("returns all the user's screenshots", async () => {
    const screenshots = [{ id: "s1" }, { id: "s2" }];
    mocks.getUserAll.mockResolvedValue(screenshots);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(screenshots);
    expect(mocks.getUserAll).toHaveBeenCalledWith("user-1");
  });
});

describe("GET /api/v1/screenshots/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "s1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(getHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the screenshot for its owner", async () => {
    const screenshot = { id: "s1", userId: "user-1" };
    mocks.get.mockResolvedValue(screenshot);

    const result = await getHandler(makeEvent({ params: { id: "s1" } }));

    expect(result).toEqual(screenshot);
  });

  it("rejects with 404 when the screenshot does not exist", async () => {
    mocks.get.mockResolvedValue(undefined);
    await expect(
      getHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 404 when the screenshot belongs to another user", async () => {
    mocks.get.mockResolvedValue({ id: "s1", userId: "other-user" });
    await expect(
      getHandler(makeEvent({ params: { id: "s1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("DELETE /api/v1/screenshots/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "s1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("deletes the screenshot for its owner", async () => {
    mocks.get.mockResolvedValue({ id: "s1", userId: "user-1" });
    mocks.delete.mockResolvedValue(undefined);

    await deleteHandler(makeEvent({ params: { id: "s1" } }));

    expect(mocks.delete).toHaveBeenCalledWith("s1");
  });

  it("rejects with 404 when the screenshot does not exist", async () => {
    mocks.get.mockResolvedValue(undefined);
    await expect(
      deleteHandler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects with 404 when the screenshot belongs to another user", async () => {
    mocks.get.mockResolvedValue({ id: "s1", userId: "other-user" });
    await expect(
      deleteHandler(makeEvent({ params: { id: "s1" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.delete).not.toHaveBeenCalled();
  });
});
