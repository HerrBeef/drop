import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import membersHandler from "./members.patch";
import ratingsHandler from "./ratings.patch";
import indexHandler from "./index.patch";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  userGroupFindUnique: vi.fn(),
  userGroupFindFirst: vi.fn(),
  userGroupUpdate: vi.fn(),
  bannedAgeRatingDeleteMany: vi.fn(),
  bannedAgeRatingCreateMany: vi.fn(),
  bannedAgeRatingFindMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    userGroup: {
      findUnique: mocks.userGroupFindUnique,
      findFirst: mocks.userGroupFindFirst,
      update: mocks.userGroupUpdate,
    },
    bannedAgeRating: {
      deleteMany: mocks.bannedAgeRatingDeleteMany,
      createMany: mocks.bannedAgeRatingCreateMany,
      findMany: mocks.bannedAgeRatingFindMany,
    },
    $transaction: mocks.transaction,
  },
}));

describe("PATCH /api/v1/admin/groups/[id]/members", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      membersHandler(
        makeEvent({ params: { id: "g1" }, body: { userIds: [] } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("sets the group members", async () => {
    mocks.userGroupFindUnique
      .mockResolvedValueOnce({ id: "g1" })
      .mockResolvedValueOnce({
        id: "g1",
        users: [{ id: "u1", username: "alice", displayName: "Alice" }],
      });
    mocks.userGroupUpdate.mockResolvedValue({});

    const result = await membersHandler(
      makeEvent({ params: { id: "g1" }, body: { userIds: ["u1"] } }),
    );

    expect(mocks.userGroupUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: { users: { set: [{ id: "u1" }] } },
      }),
    );
    expect(result?.users).toEqual([
      { id: "u1", username: "alice", displayName: "Alice" },
    ]);
  });

  it("rejects with 404 when the group does not exist", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    await expect(
      membersHandler(
        makeEvent({ params: { id: "nope" }, body: { userIds: [] } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 when userIds is not an array", async () => {
    await expect(
      membersHandler(
        makeEvent({ params: { id: "g1" }, body: { userIds: "u1" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("PATCH /api/v1/admin/groups/[id]/ratings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.transaction.mockImplementation((queries: unknown[]) =>
      Promise.all(queries),
    );
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      ratingsHandler(
        makeEvent({ params: { id: "g1" }, body: { bannedRatings: [] } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("replaces banned ratings in a transaction", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1" });
    mocks.bannedAgeRatingDeleteMany.mockResolvedValue({ count: 1 });
    mocks.bannedAgeRatingCreateMany.mockResolvedValue({ count: 1 });
    mocks.bannedAgeRatingFindMany.mockResolvedValue([
      { userGroupId: "g1", organization: "ESRB", rating: "M" },
    ]);

    const result = await ratingsHandler(
      makeEvent({
        params: { id: "g1" },
        body: { bannedRatings: [{ organization: "ESRB", rating: "M" }] },
      }),
    );

    expect(result).toEqual([
      { userGroupId: "g1", organization: "ESRB", rating: "M" },
    ]);
    expect(mocks.bannedAgeRatingDeleteMany).toHaveBeenCalledWith({
      where: { userGroupId: "g1" },
    });
  });

  it("rejects with 404 when the group does not exist", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    await expect(
      ratingsHandler(
        makeEvent({ params: { id: "nope" }, body: { bannedRatings: [] } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 for an invalid organization", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1" });
    await expect(
      ratingsHandler(
        makeEvent({
          params: { id: "g1" },
          body: { bannedRatings: [{ organization: "bogus", rating: "M" }] },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an invalid rating", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1" });
    await expect(
      ratingsHandler(
        makeEvent({
          params: { id: "g1" },
          body: {
            bannedRatings: [{ organization: "ESRB", rating: "INVALID" }],
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("PATCH /api/v1/admin/groups/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      indexHandler(
        makeEvent({ params: { id: "g1" }, body: { name: "New Name" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("updates the group name and description", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1", name: "Old" });
    mocks.userGroupFindFirst.mockResolvedValue(null);
    mocks.userGroupUpdate.mockResolvedValue({
      id: "g1",
      name: "New Name",
      description: "desc",
    });

    const result = await indexHandler(
      makeEvent({
        params: { id: "g1" },
        body: { name: "New Name", description: "desc" },
      }),
    );

    expect(result.name).toBe("New Name");
  });

  it("rejects with 404 when the group does not exist", async () => {
    mocks.userGroupFindUnique.mockResolvedValue(null);
    await expect(
      indexHandler(
        makeEvent({ params: { id: "nope" }, body: { name: "New Name" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rejects with 400 when the name is taken by another group", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1", name: "Old" });
    mocks.userGroupFindFirst.mockResolvedValue({ id: "g2", name: "New Name" });

    await expect(
      indexHandler(
        makeEvent({ params: { id: "g1" }, body: { name: "New Name" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.userGroupUpdate).not.toHaveBeenCalled();
  });

  it("allows keeping the same name (excludes self from duplicate check)", async () => {
    mocks.userGroupFindUnique.mockResolvedValue({ id: "g1", name: "Same" });
    // findFirst with id != g1 returns null (no other group has this name)
    mocks.userGroupFindFirst.mockResolvedValue(null);
    mocks.userGroupUpdate.mockResolvedValue({ id: "g1", name: "Same" });

    await indexHandler(
      makeEvent({ params: { id: "g1" }, body: { name: "Same" } }),
    );

    expect(mocks.userGroupFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ name: "Same", id: { not: "g1" } }),
      }),
    );
    expect(mocks.userGroupUpdate).toHaveBeenCalled();
  });

  it("rejects with 400 when the name is too short", async () => {
    await expect(
      indexHandler(makeEvent({ params: { id: "g1" }, body: { name: "a" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
