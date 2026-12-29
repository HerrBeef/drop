import type { IncomingMessage } from "node:http";
import { Readable, Writable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import screenshotManager from "./index";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
  delete: vi.fn(),
  create: vi.fn(),
  createWithStream: vi.fn(),
  deleteAsSystem: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    screenshot: {
      findUnique: mocks.findUnique,
      findMany: mocks.findMany,
      delete: mocks.delete,
      create: mocks.create,
    },
  },
}));

vi.mock("../objects", () => ({
  default: {
    createWithStream: mocks.createWithStream,
    deleteAsSystem: mocks.deleteAsSystem,
  },
}));

function input() {
  return Readable.from([Buffer.from("image")]) as IncomingMessage;
}

describe("screenshot manager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.delete.mockResolvedValue({});
    mocks.create.mockResolvedValue({});
    mocks.createWithStream.mockResolvedValue(
      new Writable({
        write(_c, _e, cb) {
          cb();
        },
      }),
    );
    mocks.deleteAsSystem.mockResolvedValue(true);
  });

  it("gets a screenshot by ID", async () => {
    const screenshot = { id: "shot-1" };
    mocks.findUnique.mockResolvedValue(screenshot);

    await expect(screenshotManager.get("shot-1")).resolves.toBe(screenshot);
    expect(mocks.findUnique).toHaveBeenCalledWith({ where: { id: "shot-1" } });
  });

  it("lists all screenshots for a user", async () => {
    await screenshotManager.getUserAll("user-1");

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
  });

  it("lists user screenshots for a game", async () => {
    await screenshotManager.getUserAllByGame("user-1", "game-1");

    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { gameId: "game-1", userId: "user-1" },
    });
  });

  it("returns false when deleting a missing screenshot", async () => {
    await expect(screenshotManager.delete("missing")).resolves.toBe(false);
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("deletes the database row and stored object", async () => {
    mocks.findUnique.mockResolvedValue({ id: "shot-1", objectId: "object-1" });

    await expect(screenshotManager.delete("shot-1")).resolves.toBe(true);
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: "shot-1" } });
    expect(mocks.deleteAsSystem).toHaveBeenCalledWith("object-1");
  });

  it("uploads a screenshot with its capture timestamp and ACL", async () => {
    const capturedAt = "2026-01-02T03:04:05.000Z";

    await screenshotManager.upload("user-1", "game-1", input(), capturedAt);

    const objectId = mocks.createWithStream.mock.calls[0][0] as string;
    expect(mocks.createWithStream).toHaveBeenCalledWith(
      objectId,
      { createdAt: capturedAt },
      ["user-1:read"],
    );
    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        gameId: "game-1",
        userId: "user-1",
        objectId,
        private: true,
        createdAt: new Date(capturedAt),
      },
    });
  });

  it("uses the current time when capturedAt is omitted", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    try {
      await screenshotManager.upload("user-1", "game-1", input());

      expect(mocks.createWithStream).toHaveBeenCalledWith(
        expect.any(String),
        { createdAt: "2026-02-03T04:05:06.000Z" },
        ["user-1:read"],
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects missing storage streams", async () => {
    mocks.createWithStream.mockResolvedValue(undefined);

    await expect(
      screenshotManager.upload("user-1", "game-1", input()),
    ).rejects.toMatchObject({
      statusCode: 500,
      statusMessage: "Failed to create writing stream to storage backend.",
    });
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
