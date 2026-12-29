import { beforeEach, describe, expect, it, vi } from "vitest";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  DropBoundSchema,
  DropBoundType,
  TorrentialBoundType,
} from "../../proto/torrential/proto/core_pb";
import { ServerGamesResponseSchema } from "../../proto/torrential/proto/manifest_pb";
import processor from "./server-games";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
}));

vi.mock("../../db/database", () => ({
  default: { game: { findMany: mocks.findMany } },
}));

function makeQuery() {
  return create(DropBoundSchema, {
    messageId: "games-1",
    type: DropBoundType.SERVER_GAMES_QUERY,
    data: new Uint8Array(),
  });
}

describe("serverGamesProcessor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns games and versions with downloadable paths", async () => {
    mocks.findMany.mockResolvedValue([
      { id: "game-1", versions: [{ versionId: "version-1" }] },
      {
        id: "game-2",
        versions: [{ versionId: "version-2" }, { versionId: "version-3" }],
      },
    ]);

    const result = await processor.run(makeQuery());

    expect(mocks.findMany).toHaveBeenCalledWith({
      select: {
        id: true,
        versions: {
          select: { versionId: true },
          where: { versionPath: { not: null } },
        },
      },
    });
    expect(result).toBeDefined();
    if (!result) return;
    expect(result.type).toBe(TorrentialBoundType.SERVER_GAMES_RESPONSE);
    expect(result.schema).toBe(ServerGamesResponseSchema);
    const decoded = fromBinary(
      ServerGamesResponseSchema,
      toBinary(ServerGamesResponseSchema, result.data),
    );
    expect(
      decoded.games.map((game) => ({
        id: game.id,
        versions: game.versions.map((version) => version.versionId),
      })),
    ).toEqual([
      { id: "game-1", versions: ["version-1"] },
      { id: "game-2", versions: ["version-2", "version-3"] },
    ]);
  });

  it("returns an empty response when no games exist", async () => {
    mocks.findMany.mockResolvedValue([]);

    const result = await processor.run(makeQuery());

    expect(result).toBeDefined();
    if (!result) return;
    expect(
      fromBinary(
        ServerGamesResponseSchema,
        toBinary(ServerGamesResponseSchema, result.data),
      ).games,
    ).toEqual([]);
  });
});
