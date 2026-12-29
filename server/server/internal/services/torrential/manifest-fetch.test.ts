import { beforeEach, describe, expect, it, vi } from "vitest";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { LibraryBackend } from "~/prisma/client/client";
import {
  DropBoundSchema,
  DropBoundType,
  TorrentialBoundType,
} from "../../proto/torrential/proto/core_pb";
import {
  VersionQuerySchema,
  VersionResponse_LibrarySource_LibraryBackend,
  VersionResponseSchema,
} from "../../proto/torrential/proto/version_pb";
import processor from "./manifest-fetch";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock("../../db/database", () => ({
  default: { gameVersion: { findUnique: mocks.findUnique } },
}));

function makeQuery(versionId = "version-1") {
  return create(DropBoundSchema, {
    messageId: "version-query-1",
    type: DropBoundType.VERSION_QUERY,
    data: toBinary(
      VersionQuerySchema,
      create(VersionQuerySchema, { versionId }),
    ),
  });
}

function makeVersion(backend = LibraryBackend.Filesystem) {
  return {
    dropletManifest: JSON.stringify({
      version: "2",
      size: 1024,
      key: Array.from({ length: 16 }, (_, index) => index),
      chunks: {
        "chunk-1": {
          checksum: "checksum-1",
          iv: new Array(16).fill(2),
          files: [
            {
              filename: "game.exe",
              start: 0,
              length: 1024,
              permissions: 0o644,
            },
          ],
        },
      },
    }),
    versionPath: "/versions/version-1",
    game: {
      libraryPath: "/library/game-1",
      library: {
        id: "library-1",
        options: { format: "zip" },
        backend,
      },
    },
  };
}

describe("manifestFetchProcessor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects when the requested version does not exist", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(processor.run(makeQuery("missing"))).rejects.toBe(
      "Game version not found",
    );
    expect(mocks.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { versionId: "missing" } }),
    );
  });

  it("converts a stored manifest and filesystem source to a version response", async () => {
    mocks.findUnique.mockResolvedValue(makeVersion());

    const result = await processor.run(makeQuery());

    expect(result).toBeDefined();
    if (!result) return;
    expect(result.type).toBe(TorrentialBoundType.VERSION_RESPONSE);
    expect(result.schema).toBe(VersionResponseSchema);
    const decoded = fromBinary(
      VersionResponseSchema,
      toBinary(VersionResponseSchema, result.data),
    );
    expect(decoded.manifest?.version).toBe("2");
    expect(decoded.manifest?.size).toBe(1024n);
    expect(Array.from(decoded.manifest?.key ?? [])).toEqual(
      Array.from({ length: 16 }, (_, index) => index),
    );
    expect(decoded.manifest?.chunks["chunk-1"]).toMatchObject({
      checksum: "checksum-1",
    });
    expect(Array.from(decoded.manifest?.chunks["chunk-1"].iv ?? [])).toEqual(
      new Array(16).fill(2),
    );
    expect(decoded.manifest?.chunks["chunk-1"].files[0]).toMatchObject({
      filename: "game.exe",
      start: 0n,
      length: 1024n,
      permissions: 0o644,
    });
    expect(decoded.source).toMatchObject({
      id: "library-1",
      options: JSON.stringify({ format: "zip" }),
      backend: VersionResponse_LibrarySource_LibraryBackend.FILESYSTEM,
    });
    expect(decoded.libraryPath).toBe("/library/game-1");
    expect(decoded.versionPath).toBe("/versions/version-1");
  });

  it("maps flat filesystem libraries to the protobuf backend", async () => {
    mocks.findUnique.mockResolvedValue(
      makeVersion(LibraryBackend.FlatFilesystem),
    );

    const result = await processor.run(makeQuery());

    expect(result).toBeDefined();
    if (!result) return;
    const decoded = fromBinary(
      VersionResponseSchema,
      toBinary(VersionResponseSchema, result.data),
    );
    expect(decoded.source?.backend).toBe(
      VersionResponse_LibrarySource_LibraryBackend.FLAT_FILESYSTEM,
    );
  });

  it("propagates invalid stored manifest JSON", async () => {
    const version = makeVersion();
    version.dropletManifest = "not-json";
    mocks.findUnique.mockResolvedValue(version);

    await expect(processor.run(makeQuery())).rejects.toThrow();
  });
});
