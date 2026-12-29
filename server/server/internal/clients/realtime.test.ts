import { beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeChannel } from "../realtime";
import type { ClientAuthTokenEvent } from "../realtime";
import type { PeerImpl } from "../tasks";
import { publishAuthToken, subscribeToRealtimeAuth } from "./realtime";

const mocks = vi.hoisted(() => ({
  getRealtimeBus: vi.fn(),
  subscribe: vi.fn(),
  publish: vi.fn(),
  warn: vi.fn(),
}));

vi.mock("../realtime", () => ({
  RealtimeChannel: { ClientAuth: "drop_client_auth" },
  getRealtimeBus: mocks.getRealtimeBus,
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { warn: mocks.warn },
}));

function makeEvent(): ClientAuthTokenEvent {
  return {
    type: RealtimeChannel.ClientAuth,
    clientId: "client-1",
    token: "token-1",
  };
}

function makePeer() {
  return { send: vi.fn(), close: vi.fn() } as unknown as PeerImpl;
}

describe("client auth realtime", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRealtimeBus.mockReturnValue({
      subscribe: mocks.subscribe,
      publish: mocks.publish,
      isConnected: true,
    });
    mocks.subscribe.mockReturnValue(vi.fn());
    mocks.publish.mockResolvedValue(undefined);
  });

  it("delivers remote tokens to a local peer", () => {
    const peer = makePeer();
    const peers = new Map([["client-1", peer]]);
    subscribeToRealtimeAuth(peers);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: ClientAuthTokenEvent,
    ) => void;

    listener(makeEvent());

    expect(mocks.subscribe).toHaveBeenCalledWith(
      RealtimeChannel.ClientAuth,
      expect.any(Function),
    );
    expect(peer.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "token", value: "client-1/token-1" }),
    );
  });

  it("ignores other channels and unknown clients", () => {
    const peer = makePeer();
    const peers = new Map([["client-1", peer]]);
    subscribeToRealtimeAuth(peers);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: ClientAuthTokenEvent,
    ) => void;

    listener({
      ...makeEvent(),
      type: "drop_notification",
    } as unknown as ClientAuthTokenEvent);
    listener({ ...makeEvent(), clientId: "missing" });

    expect(peer.send).not.toHaveBeenCalled();
  });

  it("removes peers whose send operation fails", () => {
    const error = new Error("socket closed");
    const peer = makePeer();
    vi.mocked(peer.send).mockImplementation(() => {
      throw error;
    });
    const peers = new Map([["client-1", peer]]);
    subscribeToRealtimeAuth(peers);
    const listener = mocks.subscribe.mock.calls[0][1] as (
      event: ClientAuthTokenEvent,
    ) => void;

    listener(makeEvent());

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, clientId: "client-1" },
      "Failed to send remote auth token",
    );
    expect(peers.has("client-1")).toBe(false);
  });

  it("returns a no-op subscription when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(subscribeToRealtimeAuth(new Map())).not.toThrow();
  });

  it("publishes tokens while connected", () => {
    publishAuthToken("client-1", "token-1");

    expect(mocks.publish).toHaveBeenCalledWith(makeEvent());
  });

  it("does not publish while disconnected", () => {
    mocks.getRealtimeBus.mockReturnValue({
      publish: mocks.publish,
      isConnected: false,
    });

    publishAuthToken("client-1", "token-1");

    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it("logs asynchronous publish failures", async () => {
    const error = new Error("publish failed");
    mocks.publish.mockRejectedValue(error);

    publishAuthToken("client-1", "token-1");
    await Promise.resolve();

    expect(mocks.warn).toHaveBeenCalledWith(
      { err: error, clientId: "client-1" },
      "Failed to publish auth token",
    );
  });

  it("ignores publish failures when realtime is unavailable", () => {
    mocks.getRealtimeBus.mockImplementation(() => {
      throw new Error("not configured");
    });

    expect(() => publishAuthToken("client-1", "token-1")).not.toThrow();
  });
});
