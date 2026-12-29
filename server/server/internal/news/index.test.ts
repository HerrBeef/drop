import { beforeEach, describe, expect, it, vi } from "vitest";
import newsManager from "./index";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  findMany: vi.fn(),
  findUnique: vi.fn(),
  updateManyAndReturn: vi.fn(),
  delete: vi.fn(),
  deleteAsSystem: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    article: {
      create: mocks.create,
      findMany: mocks.findMany,
      findUnique: mocks.findUnique,
      updateManyAndReturn: mocks.updateManyAndReturn,
      delete: mocks.delete,
    },
  },
}));

vi.mock("../objects", () => ({
  default: { deleteAsSystem: mocks.deleteAsSystem },
}));

const articleInclude = {
  author: { select: { id: true, displayName: true } },
  tags: true,
};

describe("news manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.create.mockResolvedValue({ id: "article-1" });
    mocks.findMany.mockResolvedValue([]);
    mocks.findUnique.mockResolvedValue(null);
    mocks.updateManyAndReturn.mockResolvedValue([{ id: "article-1" }]);
    mocks.delete.mockResolvedValue({});
    mocks.deleteAsSystem.mockResolvedValue(true);
  });

  it("creates articles with tags, author, and an optional image", async () => {
    await newsManager.create({
      title: "Title",
      content: "Content",
      description: "Description",
      tags: ["one", "two"],
      authorId: "user-1",
      imageObjectId: "image-1",
    });

    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        title: "Title",
        description: "Description",
        content: "Content",
        tags: {
          connectOrCreate: [
            { where: { name: "one" }, create: { name: "one" } },
            { where: { name: "two" }, create: { name: "two" } },
          ],
        },
        imageObjectId: "image-1",
        author: { connect: { id: "user-1" } },
      },
      include: articleInclude,
    });
  });

  it("omits a missing image when creating articles", async () => {
    await newsManager.create({
      title: "Title",
      content: "Content",
      description: "Description",
      tags: [],
      authorId: "user-1",
    });

    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.not.objectContaining({ imageObjectId: expect.anything() }),
      include: articleInclude,
    });
  });

  it("uses default fetch pagination and ordering", async () => {
    await newsManager.fetch();

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { AND: [] },
      take: 10,
      skip: 0,
      orderBy: { publishedAt: "desc" },
      include: articleInclude,
    });
  });

  it("filters articles by tags and search text", async () => {
    await newsManager.fetch({
      take: 5,
      skip: 10,
      orderBy: "asc",
      tags: ["news", "updates"],
      search: "release",
    });

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          { tags: { some: { OR: [{ name: "news" }, { name: "updates" }] } } },
          {
            title: { search: "release" },
            description: { search: "release" },
            content: { search: "release" },
          },
        ],
      },
      take: 5,
      skip: 10,
      orderBy: { publishedAt: "asc" },
      include: articleInclude,
    });
  });

  it("fetches an article by ID", async () => {
    await newsManager.fetchById("article-1");

    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: "article-1" },
      include: articleInclude,
    });
  });

  it("returns the first updated article or undefined", async () => {
    await expect(
      newsManager.update("article-1", { title: "Updated" }),
    ).resolves.toEqual({ id: "article-1" });
    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith({
      where: { id: "article-1" },
      data: { title: "Updated" },
    });

    mocks.updateManyAndReturn.mockResolvedValue([]);
    await expect(newsManager.update("missing", {})).resolves.toBeUndefined();
  });

  it("returns false when deleting a missing article", async () => {
    await expect(newsManager.delete("missing")).resolves.toBe(false);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("deletes an article without an image", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "article-1",
      imageObjectId: null,
    });

    await expect(newsManager.delete("article-1")).resolves.toBe(true);
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: "article-1" } });
    expect(mocks.deleteAsSystem).not.toHaveBeenCalled();
  });

  it("deletes an associated image object", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "article-1",
      imageObjectId: "image-1",
    });
    mocks.deleteAsSystem.mockResolvedValue(false);

    await expect(newsManager.delete("article-1")).resolves.toBe(false);
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("image-1");
  });
});
