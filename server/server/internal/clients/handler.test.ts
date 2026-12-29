import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeerImpl } from "../tasks";
import type { ClientMetadata } from "./handler";
import { AuthMode, ClientHandler } from "./handler";

const mocks = vi.hoisted(() => ({
  randomUUID: vi.fn(),
  authCreate: vi.fn(),
  authFindFirst: vi.fn(),
  authUpdateMany: vi.fn(),
  authDeleteMany: vi.fn(),
  clientCreate: vi.fn(),
  clientFindUnique: vi.fn(),
  clientDelete: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  blacklistClient: vi.fn(),
  cacheUserSessions: vi.fn(),
  cacheUserStats: vi.fn(),
  upsertCapability: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("node:crypto", () => ({ randomUUID: mocks.randomUUID }));

vi.mock("../db/database", () => ({
  default: {
    clientAuthRequest: {
      create: mocks.authCreate,
      findFirst: mocks.authFindFirst,
      updateMany: mocks.authUpdateMany,
      deleteMany: mocks.authDeleteMany,
    },
    client: {
      create: mocks.clientCreate,
      findUnique: mocks.clientFindUnique,
      delete: mocks.clientDelete,
    },
  },
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({ blacklistClient: mocks.blacklistClient }),
}));

vi.mock("~/server/internal/userstats", () => ({
  default: {
    cacheUserSessions: mocks.cacheUserSessions,
    cacheUserStats: mocks.cacheUserStats,
  },
}));

vi.mock("./capabilities", () => ({
  default: { upsertClientCapability: mocks.upsertCapability },
}));

vi.mock("./realtime", () => ({
  subscribeToRealtimeAuth: mocks.subscribe,
  publishAuthToken: mocks.publish,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

const metadata: ClientMetadata = {
  name: "Test Client",
  platform: "windows" as ClientMetadata["platform"],
  capabilities: {},
  mode: AuthMode.Code,
};

function makePeer() {
  return { send: vi.fn(), close: vi.fn() } as unknown as PeerImpl;
}

describe("client handler", () => {
  let handler: ClientHandler;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.randomUUID.mockReturnValue("abcdef123456");
    mocks.authCreate.mockResolvedValue({});
    mocks.authFindFirst.mockResolvedValue(null);
    mocks.authUpdateMany.mockResolvedValue({ count: 1 });
    mocks.authDeleteMany.mockResolvedValue({ count: 1 });
    mocks.clientCreate.mockResolvedValue({ id: "client-1" });
    mocks.subscribe.mockReturnValue(vi.fn());
    handler = new ClientHandler();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("subscribes to realtime authentication events", () => {
    expect(mocks.subscribe).toHaveBeenCalledTimes(1);
    expect(mocks.subscribe.mock.calls[0][0]).toBeInstanceOf(Map);
  });

  it("initiates code authorization with a short uppercase code", async () => {
    await expect(handler.initiate(metadata)).resolves.toBe("ABCDEF1");

    expect(mocks.authCreate).toHaveBeenCalledWith({
      data: {
        id: "abcdef123456",
        code: "ABCDEF1",
        mode: AuthMode.Code,
        data: metadata,
        expiresAt: expect.any(Date),
      },
    });
  });

  it("initiates callback authorization with an authorize path", async () => {
    await expect(
      handler.initiate({ ...metadata, mode: AuthMode.Callback }),
    ).resolves.toBe("/client/authorize/abcdef123456");

    expect(mocks.authCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: undefined,
        mode: AuthMode.Callback,
      }),
    });
  });

  it("connects a code listener and marks the request connected", async () => {
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      peerConnected: false,
    });
    const peer = makePeer();

    await expect(handler.connectCodeListener("ABCDEF1", peer)).resolves.toBe(
      "client-1",
    );
    expect(mocks.authUpdateMany).toHaveBeenCalledWith({
      where: { id: "client-1" },
      data: { peerConnected: true },
    });
    const entry = await handler.fetchClient("client-1");
    expect(entry?.peer).toBe(peer);
  });

  it("rejects invalid and already-connected codes", async () => {
    await expect(
      handler.connectCodeListener("bad", makePeer()),
    ).rejects.toMatchObject({
      statusCode: 403,
      statusMessage: "Invalid or unknown code.",
    });

    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      peerConnected: true,
    });
    await expect(
      handler.connectCodeListener("ABCDEF1", makePeer()),
    ).rejects.toMatchObject({
      statusCode: 400,
      statusMessage: "Pre-existing listener for this code.",
    });
  });

  it("disconnects a code listener", async () => {
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      data: metadata,
      peerConnected: false,
    });
    const peer = makePeer();
    await handler.connectCodeListener("ABCDEF1", peer);
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      data: metadata,
      peerConnected: true,
    });

    await handler.disconnectCodeListener("client-1");

    expect(mocks.authUpdateMany).toHaveBeenLastCalledWith({
      where: { id: "client-1", expiresAt: { gt: expect.any(Date) } },
      data: { peerConnected: false },
    });
    const entry = await handler.fetchClient("client-1");
    expect(entry?.peer).toBeUndefined();
  });

  it("fetches IDs, metadata, and token metadata", async () => {
    mocks.authFindFirst.mockResolvedValueOnce({ id: "client-1" });
    await expect(handler.fetchClientIdByCode("ABCDEF1")).resolves.toBe(
      "client-1",
    );

    mocks.authFindFirst.mockResolvedValueOnce({
      id: "client-1",
      data: metadata,
      userId: "user-1",
      authToken: "token-1",
      peerConnected: false,
    });
    await expect(handler.fetchClientMetadata("client-1")).resolves.toEqual(
      metadata,
    );

    mocks.authFindFirst.mockResolvedValueOnce({
      id: "client-1",
      data: metadata,
      userId: "user-1",
      authToken: "token-1",
    });
    await expect(
      handler.fetchClientMetadataByToken("token-1"),
    ).resolves.toEqual({
      id: "client-1",
      data: metadata,
      userId: "user-1",
      authToken: "token-1",
    });
  });

  it("returns undefined for missing fetches", async () => {
    await expect(
      handler.fetchClientIdByCode("missing"),
    ).resolves.toBeUndefined();
    await expect(handler.fetchClient("missing")).resolves.toBeUndefined();
    await expect(
      handler.fetchClientMetadataByToken("missing"),
    ).resolves.toBeUndefined();
  });

  it("attaches a user and generates an auth token", async () => {
    mocks.authFindFirst.mockResolvedValue({ id: "client-1" });
    mocks.randomUUID.mockReturnValue("token-1");

    await handler.attachUserId("client-1", "user-1");
    await expect(handler.generateAuthToken("client-1")).resolves.toBe(
      "token-1",
    );

    expect(mocks.authUpdateMany).toHaveBeenNthCalledWith(1, {
      where: { id: "client-1" },
      data: { userId: "user-1" },
    });
    expect(mocks.authUpdateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "client-1" },
      data: { authToken: "token-1" },
    });
  });

  it("rejects attaching users and generating tokens for missing clients", async () => {
    await expect(handler.attachUserId("missing", "user-1")).rejects.toThrow(
      "Invalid clientId for attaching userId",
    );
    await expect(handler.generateAuthToken("missing")).rejects.toThrow(
      "Invalid clientId to generate token",
    );
  });

  it("sends tokens directly to a connected local peer", async () => {
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      data: metadata,
      peerConnected: false,
    });
    const peer = makePeer();
    await handler.connectCodeListener("ABCDEF1", peer);
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      data: metadata,
      peerConnected: true,
    });

    await handler.sendAuthToken("client-1", "token-1");

    expect(peer.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "token", value: "client-1/token-1" }),
    );
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("publishes tokens for remote peers", async () => {
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      data: metadata,
      peerConnected: true,
    });

    await handler.sendAuthToken("client-1", "token-1");

    expect(mocks.publish).toHaveBeenCalledWith("client-1", "token-1");
  });

  it("rejects token delivery for missing or unconnected clients", async () => {
    await expect(
      handler.sendAuthToken("missing", "token"),
    ).rejects.toMatchObject({
      statusCode: 500,
    });

    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      peerConnected: false,
    });
    await expect(
      handler.sendAuthToken("client-1", "token"),
    ).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("finalises authorized clients and upserts capabilities", async () => {
    const finalMetadata = {
      ...metadata,
      capabilities: { peerAPI: { enabled: true } },
    };
    mocks.authFindFirst.mockResolvedValue({
      id: "client-1",
      userId: "user-1",
      data: finalMetadata,
    });
    mocks.clientCreate.mockResolvedValue({ id: "client-1" });

    await expect(handler.finialiseClient("client-1")).resolves.toEqual({
      id: "client-1",
    });

    expect(mocks.clientCreate).toHaveBeenCalledWith({
      data: {
        id: "client-1",
        userId: "user-1",
        capabilities: [],
        name: metadata.name,
        platform: metadata.platform,
        lastConnected: expect.any(Date),
      },
    });
    expect(mocks.cacheUserSessions).toHaveBeenCalledTimes(1);
    expect(mocks.upsertCapability).toHaveBeenCalledWith(
      "peerAPI",
      { enabled: true },
      "client-1",
    );
    expect(mocks.authDeleteMany).toHaveBeenCalledWith({
      where: { id: "client-1" },
    });
  });

  it("rejects finalisation for missing or unauthorized clients", async () => {
    await expect(handler.finialiseClient("missing")).rejects.toThrow(
      "Invalid client ID",
    );

    mocks.authFindFirst.mockResolvedValue({ id: "client-1", data: metadata });
    await expect(handler.finialiseClient("client-1")).rejects.toThrow(
      "Un-authorized client ID",
    );
  });

  it("removes clients and blacklists their certificates", async () => {
    mocks.clientFindUnique.mockResolvedValue({ id: "client-1" });

    await expect(handler.removeClient("client-1")).resolves.toBe(true);

    expect(mocks.blacklistClient).toHaveBeenCalledWith("client-1");
    expect(mocks.clientDelete).toHaveBeenCalledWith({
      where: { id: "client-1" },
    });
    expect(mocks.cacheUserStats).toHaveBeenCalledTimes(1);
  });

  it("returns false when removing a missing client", async () => {
    mocks.clientFindUnique.mockResolvedValue(null);

    await expect(handler.removeClient("missing")).resolves.toBe(false);
    expect(mocks.clientDelete).not.toHaveBeenCalled();
  });
});
