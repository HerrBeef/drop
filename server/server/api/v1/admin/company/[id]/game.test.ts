import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import postHandler from "./game.post";
import patchHandler from "./game.patch";
import deleteHandler from "./game.delete";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  gameFindUnique: vi.fn(),
  gameUpdate: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: {
      findUnique: mocks.gameFindUnique,
      update: mocks.gameUpdate,
    },
  },
}));

describe("POST /api/v1/admin/company/[id]/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      postHandler(
        makeEvent({
          params: { id: "c1" },
          body: { published: true, developed: false, id: "g1" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      postHandler(
        makeEvent({ params: { id: "c1" }, body: { published: "yes" } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when neither published nor developed", async () => {
    await expect(
      postHandler(
        makeEvent({
          params: { id: "c1" },
          body: { published: false, developed: false, id: "g1" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      postHandler(
        makeEvent({
          params: { id: "c1" },
          body: { published: true, developed: false, id: "nope" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("connects the company as publisher only", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    const game = { id: "g1", publishers: [{ id: "c1" }], developers: [] };
    mocks.gameUpdate.mockResolvedValue(game);

    const result = await postHandler(
      makeEvent({
        params: { id: "c1" },
        body: { published: true, developed: false, id: "g1" },
      }),
    );

    expect(result).toEqual(game);
    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: { publishers: { connect: { id: "c1" } } },
      }),
    );
  });

  it("connects the company as developer and publisher", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.gameUpdate.mockResolvedValue({ id: "g1" });

    await postHandler(
      makeEvent({
        params: { id: "c1" },
        body: { published: true, developed: true, id: "g1" },
      }),
    );

    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          publishers: { connect: { id: "c1" } },
          developers: { connect: { id: "c1" } },
        },
      }),
    );
  });
});

describe("PATCH /api/v1/admin/company/[id]/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      patchHandler(
        makeEvent({
          params: { id: "c1" },
          body: { action: "developed", enabled: true, id: "g1" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the action is invalid", async () => {
    await expect(
      patchHandler(
        makeEvent({
          params: { id: "c1" },
          body: { action: "bogus", enabled: true, id: "g1" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      patchHandler(
        makeEvent({
          params: { id: "c1" },
          body: { action: "developed", enabled: true, id: "nope" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("connects the developer relation when enabled", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.gameUpdate.mockResolvedValue({});

    await patchHandler(
      makeEvent({
        params: { id: "c1" },
        body: { action: "developed", enabled: true, id: "g1" },
      }),
    );

    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { developers: { connect: { id: "c1" } } },
      }),
    );
  });

  it("disconnects the publisher relation when disabled", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.gameUpdate.mockResolvedValue({});

    await patchHandler(
      makeEvent({
        params: { id: "c1" },
        body: { action: "published", enabled: false, id: "g1" },
      }),
    );

    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { publishers: { disconnect: { id: "c1" } } },
      }),
    );
  });
});

describe("DELETE /api/v1/admin/company/[id]/game", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(
      deleteHandler(makeEvent({ params: { id: "c1" }, body: { id: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      deleteHandler(makeEvent({ params: { id: "c1" }, body: {} })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 404 when the game does not exist", async () => {
    mocks.gameFindUnique.mockResolvedValue(null);
    await expect(
      deleteHandler(makeEvent({ params: { id: "c1" }, body: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("disconnects both publisher and developer relations", async () => {
    mocks.gameFindUnique.mockResolvedValue({ id: "g1" });
    mocks.gameUpdate.mockResolvedValue({});

    await deleteHandler(
      makeEvent({ params: { id: "c1" }, body: { id: "g1" } }),
    );

    expect(mocks.gameUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "g1" },
        data: {
          publishers: { disconnect: { id: "c1" } },
          developers: { disconnect: { id: "c1" } },
        },
      }),
    );
  });
});
