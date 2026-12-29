import { beforeEach, describe, expect, it, vi } from "vitest";
import { create, toBinary } from "@bufbuild/protobuf";
import {
  DropBoundSchema,
  DropBoundType,
  TorrentialBoundType,
} from "../../proto/torrential/proto/core_pb";
import {
  ClientCertResponseSchema,
  HasBackendResponseSchema,
  ListFilesResponseSchema,
  ManifestCompleteSchema,
  ManifestLogSchema,
  ManifestProgressSchema,
  PeekFileResponseSchema,
  RootCertResponseSchema,
  RpcErrorSchema,
} from "../../proto/torrential/proto/droplet_pb";

const mocks = vi.hoisted(() => ({
  registerProcessor: vi.fn(),
  writeMessage: vi.fn(),
  waitServiceHealthy: vi.fn(),
  loggerDebug: vi.fn(),
}));

vi.mock(".", () => ({
  default: {
    registerProcessor: mocks.registerProcessor,
    writeMessage: mocks.writeMessage,
    waitServiceHealthy: mocks.waitServiceHealthy,
  },
}));

vi.mock("../../logging", () => ({
  logger: { debug: mocks.loggerDebug },
}));

function makeQuery(messageId: string, type: DropBoundType, data: Uint8Array) {
  return create(DropBoundSchema, { messageId, type, data });
}

describe("dropletInterface", () => {
  let manager: (typeof import("./droplet-interface"))["default"];
  let processors: ReturnType<
    (typeof import("./droplet-interface"))["default"]["getProcessors"]
  >;

  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.writeMessage.mockResolvedValue(undefined);
    mocks.waitServiceHealthy.mockResolvedValue(undefined);
    ({ default: manager } = await import("./droplet-interface"));
    processors = manager.getProcessors();
  });

  function processor(type: DropBoundType) {
    const match = processors.find((candidate) => candidate.queryType === type);
    if (!match) throw new Error(`Missing processor for ${type}`);
    return match;
  }

  async function writtenRequest() {
    await vi.waitFor(() => expect(mocks.writeMessage).toHaveBeenCalled());
    await Promise.resolve();
    return mocks.writeMessage.mock.calls[0] as [
      string,
      { type: TorrentialBoundType; data: Record<string, unknown> },
    ];
  }

  it("registers all droplet response processors", () => {
    expect(mocks.registerProcessor).toHaveBeenCalledTimes(9);
    expect(processors.map((candidate) => candidate.queryType)).toEqual([
      DropBoundType.RPC_ERROR,
      DropBoundType.MANIFEST_COMPLETE,
      DropBoundType.MANIFEST_LOG,
      DropBoundType.MANIFEST_PROGRESS,
      DropBoundType.ROOT_CA_COMPLETE,
      DropBoundType.CLIENT_CERT_COMPLETE,
      DropBoundType.HAS_BACKEND_COMPLETE,
      DropBoundType.LIST_FILES_COMPLETE,
      DropBoundType.PEEK_FILE_COMPLETE,
    ]);
  });

  it("correlates manifest progress, logs, and completion", async () => {
    const progress = vi.fn();
    const log = vi.fn();
    const pending = manager.generateDropletManifest(
      "/games/version-1",
      progress,
      log,
    );
    const [messageId, request] = await writtenRequest();

    expect(request.type).toBe(TorrentialBoundType.GENERATE_MANIFEST);
    expect(request.data).toMatchObject({ versionDir: "/games/version-1" });

    await processor(DropBoundType.MANIFEST_PROGRESS).run(
      makeQuery(
        messageId,
        DropBoundType.MANIFEST_PROGRESS,
        toBinary(
          ManifestProgressSchema,
          create(ManifestProgressSchema, { progress: 0.75 }),
        ),
      ),
    );
    await processor(DropBoundType.MANIFEST_LOG).run(
      makeQuery(
        messageId,
        DropBoundType.MANIFEST_LOG,
        toBinary(
          ManifestLogSchema,
          create(ManifestLogSchema, { logLine: "chunk complete" }),
        ),
      ),
    );
    await processor(DropBoundType.MANIFEST_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.MANIFEST_COMPLETE,
        toBinary(
          ManifestCompleteSchema,
          create(ManifestCompleteSchema, { manifest: '{"version":"2"}' }),
        ),
      ),
    );

    expect(progress).toHaveBeenCalledWith(0.75);
    expect(log).toHaveBeenCalledWith("chunk complete");
    await expect(pending).resolves.toBe('{"version":"2"}');
  });

  it("generates a root certificate after waiting for service health", async () => {
    const pending = manager.generateRootCa();
    const [messageId, request] = await writtenRequest();

    expect(mocks.waitServiceHealthy).toHaveBeenCalledOnce();
    expect(request.type).toBe(TorrentialBoundType.GENERATE_ROOT_CA);

    await processor(DropBoundType.ROOT_CA_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.ROOT_CA_COMPLETE,
        toBinary(
          RootCertResponseSchema,
          create(RootCertResponseSchema, {
            cert: "root-cert",
            priv: "root-key",
          }),
        ),
      ),
    );

    await expect(pending).resolves.toEqual({
      cert: "root-cert",
      priv: "root-key",
    });
  });

  it("sends client certificate parameters and resolves the response", async () => {
    const pending = manager.generateClientCert("client-1", "Player", {
      cert: "root-cert",
      priv: "root-key",
    });
    const [messageId, request] = await writtenRequest();

    expect(request.type).toBe(TorrentialBoundType.GENERATE_CLIENT_CERT);
    expect(request.data).toMatchObject({
      clientId: "client-1",
      clientName: "Player",
      rootCert: "root-cert",
      rootPriv: "root-key",
    });

    await processor(DropBoundType.CLIENT_CERT_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.CLIENT_CERT_COMPLETE,
        toBinary(
          ClientCertResponseSchema,
          create(ClientCertResponseSchema, {
            cert: "client-cert",
            priv: "client-key",
          }),
        ),
      ),
    );

    await expect(pending).resolves.toEqual({
      cert: "client-cert",
      priv: "client-key",
    });
  });

  it("resolves backend detection responses", async () => {
    const pending = manager.hasBackend("/games/version-1");
    const [messageId, request] = await writtenRequest();

    expect(request.type).toBe(TorrentialBoundType.HAS_BACKEND_QUERY);
    await processor(DropBoundType.HAS_BACKEND_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.HAS_BACKEND_COMPLETE,
        toBinary(
          HasBackendResponseSchema,
          create(HasBackendResponseSchema, { result: true }),
        ),
      ),
    );

    await expect(pending).resolves.toBe(true);
  });

  it("resolves file lists", async () => {
    const pending = manager.listFiles("/games/version-1");
    const [messageId, request] = await writtenRequest();

    expect(request.type).toBe(TorrentialBoundType.LIST_FILES_QUERY);
    await processor(DropBoundType.LIST_FILES_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.LIST_FILES_COMPLETE,
        toBinary(
          ListFilesResponseSchema,
          create(ListFilesResponseSchema, {
            files: ["game.exe", "data.bin"],
          }),
        ),
      ),
    );

    await expect(pending).resolves.toEqual(["game.exe", "data.bin"]);
  });

  it("converts peeked file sizes to numbers", async () => {
    const pending = manager.peekFile("/games/version-1", "game.exe");
    const [messageId, request] = await writtenRequest();

    expect(request.type).toBe(TorrentialBoundType.PEEK_FILE_QUERY);
    await processor(DropBoundType.PEEK_FILE_COMPLETE).run(
      makeQuery(
        messageId,
        DropBoundType.PEEK_FILE_COMPLETE,
        toBinary(
          PeekFileResponseSchema,
          create(PeekFileResponseSchema, { size: 12345n }),
        ),
      ),
    );

    await expect(pending).resolves.toBe(12345);
  });

  it("rejects the pending request on an RPC error", async () => {
    const pending = manager.hasBackend("/games/version-1");
    const rejection = expect(pending).rejects.toBe("backend failed");
    const [messageId] = await writtenRequest();

    await processor(DropBoundType.RPC_ERROR).run(
      makeQuery(
        messageId,
        DropBoundType.RPC_ERROR,
        toBinary(
          RpcErrorSchema,
          create(RpcErrorSchema, { error: "backend failed" }),
        ),
      ),
    );

    await rejection;
  });

  it("ignores responses for old message IDs", async () => {
    const result = await processor(DropBoundType.MANIFEST_PROGRESS).run(
      makeQuery(
        "old-message",
        DropBoundType.MANIFEST_PROGRESS,
        toBinary(
          ManifestProgressSchema,
          create(ManifestProgressSchema, { progress: 1 }),
        ),
      ),
    );

    expect(result).toBeUndefined();
    expect(mocks.loggerDebug).toHaveBeenCalledWith(
      `got a droplet message with old message id: ${DropBoundType.MANIFEST_PROGRESS}, old-message`,
    );
  });
});
