import { beforeEach, describe, expect, it, vi } from "vitest";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { StringValueSchema } from "@bufbuild/protobuf/wkt";
import {
  DropBoundSchema,
  DropBoundType,
  TorrentialBoundSchema,
  TorrentialBoundType,
} from "../../proto/torrential/proto/core_pb";
import { TorrentialService } from ".";

const mocks = vi.hoisted(() => ({
  loggerInfo: vi.fn(),
  loggerWarn: vi.fn(),
  findVersion: vi.fn(),
  findGames: vi.fn(),
}));

vi.mock("..", () => ({
  Service: class {
    logger = { info: mocks.loggerInfo, warn: mocks.loggerWarn };
    waitServiceHealthy = vi.fn().mockResolvedValue(undefined);
  },
}));

vi.mock("../../logging", () => ({
  logger: { info: mocks.loggerInfo, warn: mocks.loggerWarn },
}));

vi.mock("../../db/database", () => ({
  default: {
    gameVersion: { findUnique: mocks.findVersion },
    game: { findMany: mocks.findGames },
  },
}));

type SocketMock = { write: ReturnType<typeof vi.fn> };
type ServiceInternals = {
  socket: SocketMock | undefined;
  readbuf: Buffer;
  queueRead: () => Promise<void>;
};

function internals(service: TorrentialService) {
  return service as unknown as ServiceInternals;
}

function attachSocket(service: TorrentialService) {
  const socket = { write: vi.fn() };
  internals(service).socket = socket;
  return socket;
}

function makeResponse(value = "ok") {
  return {
    type: TorrentialBoundType.SERVER_GAMES_RESPONSE,
    schema: StringValueSchema,
    data: create(StringValueSchema, { value }),
  };
}

function makeQuery(messageId: string, type = DropBoundType.SERVER_GAMES_QUERY) {
  return create(DropBoundSchema, {
    messageId,
    type,
    data: new Uint8Array(),
  });
}

function frame(message: Uint8Array) {
  const length = Buffer.alloc(8);
  length.writeBigUInt64LE(BigInt(message.length), 0);
  return Buffer.concat([length, Buffer.from(message)]);
}

describe("TorrentialService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects writes while disconnected", async () => {
    const service = new TorrentialService();

    await expect(
      service.writeMessage("message-1", makeResponse()),
    ).rejects.toBe("Not connected to torrential");
  });

  it("writes a little-endian length followed by a protobuf message", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);

    await service.writeMessage("message-1", makeResponse("ready"));

    expect(socket.write).toHaveBeenCalledTimes(2);
    const length = socket.write.mock.calls[0][0] as Buffer;
    const binary = socket.write.mock.calls[1][0] as Buffer;
    expect(length.readBigUInt64LE(0)).toBe(BigInt(binary.length));
    const decoded = fromBinary(TorrentialBoundSchema, binary);
    expect(decoded.messageId).toBe("message-1");
    expect(decoded.type).toBe(TorrentialBoundType.SERVER_GAMES_RESPONSE);
    expect(fromBinary(StringValueSchema, decoded.data).value).toBe("ready");
  });

  it("waits for a complete frame before dispatching a query", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);
    const run = vi.fn().mockResolvedValue(makeResponse());
    service.registerProcessor({
      queryType: DropBoundType.SERVER_GAMES_QUERY,
      run,
    });
    const framed = frame(toBinary(DropBoundSchema, makeQuery("query-1")));
    const state = internals(service);

    state.readbuf = framed.subarray(0, 5);
    await state.queueRead();
    expect(run).not.toHaveBeenCalled();
    expect(socket.write).not.toHaveBeenCalled();

    state.readbuf = Buffer.concat([state.readbuf, framed.subarray(5)]);
    await state.queueRead();

    expect(run).toHaveBeenCalledOnce();
    expect(socket.write).toHaveBeenCalledTimes(2);
    const response = fromBinary(
      TorrentialBoundSchema,
      socket.write.mock.calls[1][0] as Buffer,
    );
    expect(response.messageId).toBe("query-1");
  });

  it("warns and drops queries without a registered processor", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);
    const state = internals(service);
    state.readbuf = frame(
      toBinary(DropBoundSchema, makeQuery("unknown", DropBoundType.RPC_ERROR)),
    );

    await state.queueRead();

    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      `no processor for query type: ${DropBoundType.RPC_ERROR}`,
    );
    expect(socket.write).not.toHaveBeenCalled();
    expect(state.readbuf.length).toBe(0);
  });

  it("returns an error response when a processor throws", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);
    service.registerProcessor({
      queryType: DropBoundType.SERVER_GAMES_QUERY,
      run: vi.fn().mockRejectedValue(new Error("boom")),
    });
    const state = internals(service);
    state.readbuf = frame(toBinary(DropBoundSchema, makeQuery("query-1")));

    await state.queueRead();

    const response = fromBinary(
      TorrentialBoundSchema,
      socket.write.mock.calls[1][0] as Buffer,
    );
    expect(response.type).toBe(TorrentialBoundType.ERROR);
    expect(fromBinary(StringValueSchema, response.data).value).toBe(
      "Error: boom",
    );
  });

  it("does not write when a processor returns no response", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);
    service.registerProcessor({
      queryType: DropBoundType.SERVER_GAMES_QUERY,
      run: vi.fn().mockResolvedValue(undefined),
    });
    const state = internals(service);
    state.readbuf = frame(toBinary(DropBoundSchema, makeQuery("query-1")));

    await state.queueRead();

    expect(socket.write).not.toHaveBeenCalled();
  });

  it("drains multiple queued frames in order", async () => {
    const service = new TorrentialService();
    const socket = attachSocket(service);
    const run = vi
      .fn()
      .mockImplementation((query) =>
        Promise.resolve(makeResponse(query.messageId)),
      );
    service.registerProcessor({
      queryType: DropBoundType.SERVER_GAMES_QUERY,
      run,
    });
    const state = internals(service);
    state.readbuf = Buffer.concat([
      frame(toBinary(DropBoundSchema, makeQuery("query-1"))),
      frame(toBinary(DropBoundSchema, makeQuery("query-2"))),
    ]);

    await state.queueRead();

    expect(run).toHaveBeenCalledTimes(2);
    expect(socket.write).toHaveBeenCalledTimes(4);
    const first = fromBinary(
      TorrentialBoundSchema,
      socket.write.mock.calls[1][0] as Buffer,
    );
    const second = fromBinary(
      TorrentialBoundSchema,
      socket.write.mock.calls[3][0] as Buffer,
    );
    expect(first.messageId).toBe("query-1");
    expect(second.messageId).toBe("query-2");
    expect(fromBinary(StringValueSchema, first.data).value).toBe("query-1");
    expect(fromBinary(StringValueSchema, second.data).value).toBe("query-2");
    expect(state.readbuf.length).toBe(0);
  });
});
