import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { Readable, Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import saveManager from "./index";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateManyAndReturn: vi.fn(),
  updateMany: vi.fn(),
  getSetting: vi.fn(),
  createWithStream: vi.fn(),
  deleteAsSystem: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    saveSlot: {
      findUnique: mocks.findUnique,
      updateManyAndReturn: mocks.updateManyAndReturn,
      updateMany: mocks.updateMany,
    },
  },
}));

vi.mock("../config/application-configuration", () => ({
  applicationSettings: { get: mocks.getSetting },
}));

vi.mock("../objects", () => ({
  default: {
    createWithStream: mocks.createWithStream,
    deleteAsSystem: mocks.deleteAsSystem,
  },
}));

function input(data: string | Buffer) {
  return Readable.from([Buffer.from(data)]) as IncomingMessage;
}

function output(error?: Error) {
  return new Writable({
    write(_chunk, _encoding, callback) {
      callback(error);
    },
  });
}

describe("save manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue({
      userId: "user-1",
      gameId: "game-1",
      index: 0,
    });
    mocks.updateManyAndReturn.mockResolvedValue([
      { historyObjectIds: ["object-1"], historyChecksums: ["hash-1"] },
    ]);
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.getSetting.mockImplementation(async (key: string) => {
      if (key === "saveSlotSizeLimit") return 1;
      if (key === "saveSlotHistoryLimit") return 2;
      return undefined;
    });
    mocks.createWithStream.mockResolvedValue(output());
    mocks.deleteAsSystem.mockResolvedValue(true);
  });

  it("deletes save objects as the system", async () => {
    await expect(
      saveManager.deleteObjectFromSave("game-1", "user-1", 0, "object-1"),
    ).resolves.toBe(true);
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("object-1");
  });

  it("rejects pushes to missing save slots", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("data")),
    ).rejects.toMatchObject({
      statusCode: 404,
      statusMessage: "Save not found",
    });
    expect(mocks.createWithStream).not.toHaveBeenCalled();
  });

  it("rejects missing storage streams", async () => {
    mocks.createWithStream.mockResolvedValue(undefined);

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("data")),
    ).rejects.toMatchObject({ statusCode: 500 });
  });

  it("streams saves and stores their SHA-256 checksum", async () => {
    await saveManager.pushSave(
      "game-1",
      "user-1",
      2,
      input("save-data"),
      "client-1",
    );

    const objectId = mocks.createWithStream.mock.calls[0][0] as string;
    const hash = createHash("sha256").update("save-data").digest("hex");
    expect(mocks.createWithStream).toHaveBeenCalledWith(
      objectId,
      {
        saveSlot: JSON.stringify({
          userId: "user-1",
          gameId: "game-1",
          index: 2,
        }),
      },
      ["user-1:read"],
    );
    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith({
      where: { userId: "user-1", gameId: "game-1", index: 2 },
      data: {
        historyObjectIds: { push: objectId },
        historyChecksums: { push: hash },
        lastUsedClientId: "client-1",
      },
    });
  });

  it("omits lastUsedClientId when no client is supplied", async () => {
    await saveManager.pushSave("game-1", "user-1", 0, input("save-data"));

    expect(mocks.updateManyAndReturn).toHaveBeenCalledWith({
      where: expect.any(Object),
      data: expect.not.objectContaining({
        lastUsedClientId: expect.anything(),
      }),
    });
  });

  it("deletes oversized objects and rejects with 413", async () => {
    mocks.getSetting.mockImplementation(async (key: string) => {
      if (key === "saveSlotSizeLimit") return 0;
      return 2;
    });

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("too large")),
    ).rejects.toMatchObject({
      statusCode: 413,
      statusMessage: "Save exceeds saveSlotSizeLimit",
    });
    const objectId = mocks.createWithStream.mock.calls[0][0];
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith(objectId);
    expect(mocks.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it("cleans up objects after other stream failures", async () => {
    const error = new Error("storage failed");
    mocks.createWithStream.mockResolvedValue(output(error));

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("data")),
    ).rejects.toThrow("storage failed");
    const objectId = mocks.createWithStream.mock.calls[0][0];
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith(objectId);
  });

  it("rejects when the save update returns no row", async () => {
    mocks.updateManyAndReturn.mockResolvedValue([]);

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("data")),
    ).rejects.toMatchObject({ statusCode: 404, message: "Save not found" });
  });

  it("prunes the oldest history beyond the configured limit", async () => {
    mocks.updateManyAndReturn.mockResolvedValue([
      {
        historyObjectIds: ["old-1", "old-2", "new-1"],
        historyChecksums: ["hash-1", "hash-2", "hash-3"],
      },
    ]);

    await saveManager.pushSave("game-1", "user-1", 0, input("data"));

    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("old-1");
    expect(mocks.deleteAsSystem).not.toHaveBeenCalledWith("old-2");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", gameId: "game-1", index: 0 },
      data: {
        historyObjectIds: ["old-2", "new-1"],
        historyChecksums: ["hash-2", "hash-3"],
      },
    });
  });

  it("rejects when pruning cannot update the save slot", async () => {
    mocks.updateManyAndReturn.mockResolvedValue([
      { historyObjectIds: ["old", "new"], historyChecksums: ["h1", "h2"] },
    ]);
    mocks.getSetting.mockImplementation(async (key: string) => {
      if (key === "saveSlotHistoryLimit") return 1;
      return 1;
    });
    mocks.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      saveManager.pushSave("game-1", "user-1", 0, input("data")),
    ).rejects.toMatchObject({ statusCode: 404, message: "Save not found" });
  });
});
