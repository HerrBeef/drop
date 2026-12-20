import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getAgeRestrictionFilter,
  getHiddenTagFilter,
  getLibraryAccessFilter,
  getGameAccessFilter,
  getGameVisibilityFilter,
} from "./ageRestrictions";

const mocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  libraryCount: vi.fn(),
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    user: { findUnique: mocks.userFindUnique },
    library: { count: mocks.libraryCount },
  },
}));

const mockUserFindUnique = mocks.userFindUnique;
const mockLibraryCount = mocks.libraryCount;

describe("getAgeRestrictionFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined for admins", async () => {
    const result = await getAgeRestrictionFilter("user-1", true);
    expect(result).toBeUndefined();
    expect(mockUserFindUnique).not.toHaveBeenCalled();
  });

  it("returns undefined when user is not found", async () => {
    mockUserFindUnique.mockResolvedValue(null);
    const result = await getAgeRestrictionFilter("user-1", false);
    expect(result).toBeUndefined();
  });

  it("returns undefined when no groups have banned ratings", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [{ bannedAgeRatings: [] }, { bannedAgeRatings: [] }],
    });
    const result = await getAgeRestrictionFilter("user-1", false);
    expect(result).toBeUndefined();
  });

  it("returns a filter excluding banned ratings", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [
        {
          bannedAgeRatings: [{ organization: "ESRB", rating: "M" }],
        },
      ],
    });
    const result = await getAgeRestrictionFilter("user-1", false);
    expect(result).toEqual({
      AND: [
        { ageRatings: { some: {} } },
        {
          NOT: {
            ageRatings: {
              some: {
                OR: [{ organization: "ESRB", rating: "M" }],
              },
            },
          },
        },
      ],
    });
  });

  it("deduplicates banned ratings across groups", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [
        { bannedAgeRatings: [{ organization: "ESRB", rating: "M" }] },
        {
          bannedAgeRatings: [
            { organization: "ESRB", rating: "M" },
            { organization: "PEGI", rating: "18" },
          ],
        },
      ],
    });
    const result = await getAgeRestrictionFilter("user-1", false);
    expect(result).toEqual({
      AND: [
        { ageRatings: { some: {} } },
        {
          NOT: {
            ageRatings: {
              some: {
                OR: [
                  { organization: "ESRB", rating: "M" },
                  { organization: "PEGI", rating: "18" },
                ],
              },
            },
          },
        },
      ],
    });
  });
});

describe("getHiddenTagFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined when user is not found", async () => {
    mockUserFindUnique.mockResolvedValue(null);
    const result = await getHiddenTagFilter("user-1");
    expect(result).toBeUndefined();
  });

  it("returns undefined when user has no hidden tags", async () => {
    mockUserFindUnique.mockResolvedValue({ hiddenTags: [] });
    const result = await getHiddenTagFilter("user-1");
    expect(result).toBeUndefined();
  });

  it("returns a filter excluding hidden tags", async () => {
    mockUserFindUnique.mockResolvedValue({
      hiddenTags: [{ id: "tag-1" }, { id: "tag-2" }],
    });
    const result = await getHiddenTagFilter("user-1");
    expect(result).toEqual({
      tags: { none: { id: { in: ["tag-1", "tag-2"] } } },
    });
  });
});

describe("getLibraryAccessFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined for admins", async () => {
    const result = await getLibraryAccessFilter("user-1", true);
    expect(result).toBeUndefined();
    expect(mockUserFindUnique).not.toHaveBeenCalled();
    expect(mockLibraryCount).not.toHaveBeenCalled();
  });

  it("returns undefined when no library has restrictions", async () => {
    mockUserFindUnique.mockResolvedValue({ groups: [{ id: "group-1" }] });
    mockLibraryCount.mockResolvedValue(0);
    const result = await getLibraryAccessFilter("user-1", false);
    expect(result).toBeUndefined();
  });

  it("returns a filter allowing open libraries and shared groups", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [{ id: "group-1" }, { id: "group-2" }],
    });
    mockLibraryCount.mockResolvedValue(1);
    const result = await getLibraryAccessFilter("user-1", false);
    expect(result).toEqual({
      OR: [
        { library: { allowedGroups: { none: {} } } },
        {
          library: {
            allowedGroups: { some: { id: { in: ["group-1", "group-2"] } } },
          },
        },
      ],
    });
  });

  it("returns a filter with empty group list when user has no groups", async () => {
    mockUserFindUnique.mockResolvedValue({ groups: [] });
    mockLibraryCount.mockResolvedValue(2);
    const result = await getLibraryAccessFilter("user-1", false);
    expect(result).toEqual({
      OR: [
        { library: { allowedGroups: { none: {} } } },
        { library: { allowedGroups: { some: { id: { in: [] } } } } },
      ],
    });
  });

  it("handles user not found with restricted libraries", async () => {
    mockUserFindUnique.mockResolvedValue(null);
    mockLibraryCount.mockResolvedValue(1);
    const result = await getLibraryAccessFilter("user-1", false);
    expect(result).toEqual({
      OR: [
        { library: { allowedGroups: { none: {} } } },
        { library: { allowedGroups: { some: { id: { in: [] } } } } },
      ],
    });
  });
});

describe("getGameAccessFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined for admins", async () => {
    const result = await getGameAccessFilter("user-1", true);
    expect(result).toBeUndefined();
  });

  it("returns undefined when no restrictions apply", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [{ bannedAgeRatings: [], id: "group-1" }],
    });
    mockLibraryCount.mockResolvedValue(0);
    const result = await getGameAccessFilter("user-1", false);
    expect(result).toBeUndefined();
  });

  it("combines age and library filters with AND", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [
        {
          id: "group-1",
          bannedAgeRatings: [{ organization: "ESRB", rating: "M" }],
        },
      ],
    });
    mockLibraryCount.mockResolvedValue(1);
    const result = await getGameAccessFilter("user-1", false);
    expect(result).toEqual({
      AND: [
        {
          AND: [
            { ageRatings: { some: {} } },
            {
              NOT: {
                ageRatings: {
                  some: { OR: [{ organization: "ESRB", rating: "M" }] },
                },
              },
            },
          ],
        },
        {
          OR: [
            { library: { allowedGroups: { none: {} } } },
            {
              library: {
                allowedGroups: { some: { id: { in: ["group-1"] } } },
              },
            },
          ],
        },
      ],
    });
  });
});

describe("getGameVisibilityFilter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined when no filters apply", async () => {
    mockUserFindUnique.mockResolvedValue({
      groups: [{ bannedAgeRatings: [], id: "group-1" }],
      hiddenTags: [],
    });
    mockLibraryCount.mockResolvedValue(0);
    const result = await getGameVisibilityFilter("user-1", false);
    expect(result).toBeUndefined();
  });

  it("includes hidden tag filter even for admins", async () => {
    // Admins bypass age + library but not their own hidden tags.
    // getHiddenTagFilter is called with its own user query.
    mockUserFindUnique.mockResolvedValue({
      hiddenTags: [{ id: "tag-1" }],
    });
    const result = await getGameVisibilityFilter("user-1", true);
    expect(result).toEqual({
      AND: [{ tags: { none: { id: { in: ["tag-1"] } } } }],
    });
  });

  it("combines all three filters with AND", async () => {
    // The three filters each query user.findUnique with different selects;
    // return a combined object covering all of them.
    mockUserFindUnique.mockResolvedValue({
      groups: [
        {
          id: "group-1",
          bannedAgeRatings: [{ organization: "ESRB", rating: "M" }],
        },
      ],
      hiddenTags: [{ id: "tag-1" }],
    });
    mockLibraryCount.mockResolvedValue(1);
    const result = await getGameVisibilityFilter("user-1", false);
    expect(result).toEqual({
      AND: [
        {
          AND: [
            { ageRatings: { some: {} } },
            {
              NOT: {
                ageRatings: {
                  some: { OR: [{ organization: "ESRB", rating: "M" }] },
                },
              },
            },
          ],
        },
        { tags: { none: { id: { in: ["tag-1"] } } } },
        {
          OR: [
            { library: { allowedGroups: { none: {} } } },
            {
              library: {
                allowedGroups: { some: { id: { in: ["group-1"] } } },
              },
            },
          ],
        },
      ],
    });
  });
});
