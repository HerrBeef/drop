import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import handler from "./upload.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  unimportedGameVersionCreate: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    unimportedGameVersion: { create: mocks.unimportedGameVersionCreate },
  },
}));

const validManifest = {
  version: "2",
  size: 1024,
  key: new Array(16).fill(1),
  chunks: {
    "9f86d081884c7d659a2feaa0c55ad015": {
      checksum: "abc",
      iv: new Array(16).fill(2),
      files: [{ filename: "game.exe", start: 0, length: 100, permissions: 0 }],
    },
  },
};

const validBody = {
  gameId: "g1",
  versionName: "1.0",
  manifest: validManifest,
  fileList: ["game.exe"],
};

describe("POST /api/v1/admin/depot/upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(handler(makeEvent({ body: validBody }))).rejects.toMatchObject(
      { statusCode: 403 },
    );
  });

  it("rejects with 400 when the body is invalid", async () => {
    await expect(
      handler(makeEvent({ body: { gameId: "g1" } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the manifest version is not '2'", async () => {
    await expect(
      handler(
        makeEvent({
          body: {
            ...validBody,
            manifest: { ...validManifest, version: "1" },
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the key is not 16 bytes", async () => {
    await expect(
      handler(
        makeEvent({
          body: {
            ...validBody,
            manifest: { ...validManifest, key: [1, 2, 3] },
          },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("accepts arbitrary chunk keys (index signature regression)", async () => {
    mocks.unimportedGameVersionCreate.mockResolvedValue({ id: "uv1" });

    const result = await handler(
      makeEvent({
        body: {
          ...validBody,
          manifest: {
            ...validManifest,
            chunks: {
              aaaa: {
                checksum: "a",
                iv: new Array(16).fill(1),
                files: [],
              },
              bbbb: {
                checksum: "b",
                iv: new Array(16).fill(2),
                files: [],
              },
            },
          },
        },
      }),
    );

    expect(result).toEqual({ id: "uv1" });
  });

  it("creates an unimported game version", async () => {
    mocks.unimportedGameVersionCreate.mockResolvedValue({ id: "uv1" });

    const result = await handler(makeEvent({ body: validBody }));

    expect(result).toEqual({ id: "uv1" });
    expect(mocks.unimportedGameVersionCreate).toHaveBeenCalledWith({
      data: {
        game: { connect: { id: "g1" } },
        versionName: "1.0",
        manifest: validManifest,
        fileList: ["game.exe"],
      },
    });
  });
});
