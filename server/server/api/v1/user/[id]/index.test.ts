import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserACL: mocks.getUserACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: { user: { findUnique: mocks.userFindUnique } },
}));

describe("GET /api/v1/user/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1", admin: false });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(
      handler(makeEvent({ params: { id: "user-2" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns the requested user's public profile", async () => {
    const user = {
      id: "user-2",
      username: "bob",
      displayName: "Bob",
      profilePictureObjectId: "pic-1",
    };
    mocks.userFindUnique.mockResolvedValue(user);

    const result = await handler(makeEvent({ params: { id: "user-2" } }));

    expect(result).toEqual(user);
    expect(mocks.userFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-2" },
        select: expect.objectContaining({
          id: true,
          username: true,
          displayName: true,
          profilePictureObjectId: true,
        }),
      }),
    );
  });

  it("rejects with 404 when the user does not exist", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    await expect(
      handler(makeEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("does not expose sensitive fields", async () => {
    mocks.userFindUnique.mockResolvedValue({
      id: "user-2",
      username: "bob",
      displayName: "Bob",
      profilePictureObjectId: "pic-1",
    });

    const result = await handler(makeEvent({ params: { id: "user-2" } }));

    expect(result).not.toHaveProperty("email");
    expect(result).not.toHaveProperty("admin");
  });
});
