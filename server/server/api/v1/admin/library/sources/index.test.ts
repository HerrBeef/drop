import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import createHandler from "./index.post";
import patchHandler from "./index.patch";
import deleteHandler from "./index.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  fetchLibraries: vi.fn(),
  addLibrary: vi.fn(),
  removeLibrary: vi.fn(),
  libraryCreate: vi.fn(),
  libraryFindUnique: vi.fn(),
  libraryUpdate: vi.fn(),
  libraryDeleteMany: vi.fn(),
  listGames: vi.fn(),
  fsStats: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/library", () => ({
  default: {
    fetchLibraries: mocks.fetchLibraries,
    addLibrary: mocks.addLibrary,
    removeLibrary: mocks.removeLibrary,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    library: {
      create: mocks.libraryCreate,
      findUnique: mocks.libraryFindUnique,
      update: mocks.libraryUpdate,
      deleteMany: mocks.libraryDeleteMany,
    },
  },
}));

vi.mock("~/server/plugins/05.library-init", () => ({
  libraryConstructors: {
    Filesystem: vi.fn(() => ({
      listGames: mocks.listGames,
      fsStats: mocks.fsStats,
    })),
    FlatFilesystem: vi.fn(() => ({
      listGames: mocks.listGames,
      fsStats: mocks.fsStats,
    })),
  },
}));

describe("GET /api/v1/admin/library/sources", () => {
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

  it("returns library sources with allowedGroups", async () => {
    const sources = [
      {
        id: "lib-1",
        name: "Main",
        working: true,
        allowedGroups: [{ id: "g1", name: "Admins" }],
      },
    ];
    mocks.fetchLibraries.mockResolvedValue(sources);

    const result = await listHandler(makeEvent({}));

    expect(result).toEqual(sources);
    expect(result[0].allowedGroups).toEqual([{ id: "g1", name: "Admins" }]);
  });
});

describe("POST /api/v1/admin/library/sources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.listGames.mockResolvedValue([]);
    mocks.fsStats.mockReturnValue({ freeSpace: 100, totalSpace: 200 });
  });

  const validBody = {
    name: "Main Library",
    backend: "Filesystem",
    options: { path: "/games" },
  };

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      createHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 for an invalid backend", async () => {
    await expect(
      createHandler(makeEvent({ body: { ...validBody, backend: "Bogus" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates a source and registers it with the library manager", async () => {
    mocks.libraryCreate.mockResolvedValue({
      id: "lib-1",
      name: "Main Library",
      backend: "Filesystem",
      options: { path: "/games" },
      allowedGroups: [],
    });

    const result = await createHandler(makeEvent({ body: validBody }));

    expect(result.working).toBe(true);
    expect(result.fsStats).toEqual({ freeSpace: 100, totalSpace: 200 });
    expect(mocks.addLibrary).toHaveBeenCalled();
  });

  it("connects allowedGroups when allowedGroupIds is provided", async () => {
    mocks.libraryCreate.mockResolvedValue({
      id: "lib-1",
      name: "Main Library",
      backend: "Filesystem",
      options: {},
      allowedGroups: [{ id: "g1", name: "Admins" }],
    });

    await createHandler(
      makeEvent({ body: { ...validBody, allowedGroupIds: ["g1"] } }),
    );

    expect(mocks.libraryCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allowedGroups: { connect: [{ id: "g1" }] },
        }),
        include: { allowedGroups: { select: { id: true, name: true } } },
      }),
    );
  });

  it("omits allowedGroups when allowedGroupIds is absent", async () => {
    mocks.libraryCreate.mockResolvedValue({
      id: "lib-1",
      name: "Main Library",
      backend: "Filesystem",
      options: {},
      allowedGroups: [],
    });

    await createHandler(makeEvent({ body: validBody }));

    const data = mocks.libraryCreate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("allowedGroups");
  });

  it("rejects with 400 when the library fails to list games", async () => {
    mocks.listGames.mockResolvedValue(undefined);
    await expect(
      createHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("PATCH /api/v1/admin/library/sources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.listGames.mockResolvedValue([]);
    mocks.libraryFindUnique.mockResolvedValue({
      id: "lib-1",
      name: "Main",
      backend: "Filesystem",
      options: {},
    });
  });

  const validBody = {
    id: "lib-1",
    name: "Renamed",
    options: { path: "/games" },
  };

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      patchHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the source does not exist", async () => {
    mocks.libraryFindUnique.mockResolvedValue(null);
    await expect(
      patchHandler(makeEvent({ body: validBody })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("updates name and options", async () => {
    mocks.libraryUpdate.mockResolvedValue({
      id: "lib-1",
      name: "Renamed",
      backend: "Filesystem",
      options: { path: "/games" },
      allowedGroups: [],
    });

    const result = await patchHandler(makeEvent({ body: validBody }));

    expect(result.name).toBe("Renamed");
    expect(mocks.libraryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "lib-1" },
        data: expect.objectContaining({
          name: "Renamed",
          options: { path: "/games" },
        }),
      }),
    );
  });

  it("sets allowedGroups when allowedGroupIds is provided", async () => {
    mocks.libraryUpdate.mockResolvedValue({
      id: "lib-1",
      name: "Renamed",
      backend: "Filesystem",
      options: {},
      allowedGroups: [{ id: "g1", name: "Admins" }],
    });

    await patchHandler(
      makeEvent({ body: { ...validBody, allowedGroupIds: ["g1"] } }),
    );

    expect(mocks.libraryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allowedGroups: { set: [{ id: "g1" }] },
        }),
      }),
    );
  });

  it("clears allowedGroups with an empty array", async () => {
    mocks.libraryUpdate.mockResolvedValue({
      id: "lib-1",
      name: "Renamed",
      backend: "Filesystem",
      options: {},
      allowedGroups: [],
    });

    await patchHandler(
      makeEvent({ body: { ...validBody, allowedGroupIds: [] } }),
    );

    expect(mocks.libraryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          allowedGroups: { set: [] },
        }),
      }),
    );
  });

  it("leaves allowedGroups untouched when allowedGroupIds is absent", async () => {
    mocks.libraryUpdate.mockResolvedValue({
      id: "lib-1",
      name: "Renamed",
      backend: "Filesystem",
      options: {},
      allowedGroups: [],
    });

    await patchHandler(makeEvent({ body: validBody }));

    const data = mocks.libraryUpdate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("allowedGroups");
  });

  it("re-registers the library with the manager after update", async () => {
    mocks.libraryUpdate.mockResolvedValue({
      id: "lib-1",
      name: "Renamed",
      backend: "Filesystem",
      options: {},
      allowedGroups: [],
    });

    await patchHandler(makeEvent({ body: validBody }));

    expect(mocks.removeLibrary).toHaveBeenCalledWith("lib-1");
    expect(mocks.addLibrary).toHaveBeenCalled();
  });
});

describe("DELETE /api/v1/admin/library/sources", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ body: { id: "lib-1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("deletes the source and removes it from the manager", async () => {
    mocks.libraryDeleteMany.mockResolvedValue({ count: 1 });

    await deleteHandler(makeEvent({ body: { id: "lib-1" } }));

    expect(mocks.libraryDeleteMany).toHaveBeenCalledWith({
      where: { id: "lib-1" },
    });
    expect(mocks.removeLibrary).toHaveBeenCalledWith("lib-1");
  });

  it("rejects with 404 when the source does not exist", async () => {
    mocks.libraryDeleteMany.mockResolvedValue({ count: 0 });
    await expect(
      deleteHandler(makeEvent({ body: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.removeLibrary).not.toHaveBeenCalled();
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(deleteHandler(makeEvent({ body: {} }))).rejects.toMatchObject({
      statusCode: 400,
    });
  });
});
