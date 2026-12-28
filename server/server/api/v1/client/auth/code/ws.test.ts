import { describe, it, expect, beforeEach, vi } from "vitest";
import { makePeer } from "~/tests/helpers";
import handler from "./ws.get";

const mocks = vi.hoisted(() => ({
  connectCodeListener: vi.fn(),
  disconnectCodeListener: vi.fn(),
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: {
    connectCodeListener: mocks.connectCodeListener,
    disconnectCodeListener: mocks.disconnectCodeListener,
  },
}));

type Peer = ReturnType<typeof makePeer>;
const hooks = handler as unknown as {
  open: (peer: Peer) => Promise<void>;
  close: (peer: Peer, details: unknown) => Promise<void>;
};

describe("WS /api/v1/client/auth/code", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends an error and closes when the code is missing", async () => {
    const peer = makePeer({ id: "p-nocode" });
    await hooks.open(peer);

    expect(peer.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: "error",
        value: "Code required in Authorization header.",
      }),
    );
    expect(peer.close).toHaveBeenCalled();
    expect(mocks.connectCodeListener).not.toHaveBeenCalled();
  });

  it("connects the code listener with the Authorization header", async () => {
    const peer = makePeer({
      id: "p-code",
      headers: { authorization: "AB-CD" },
    });
    mocks.connectCodeListener.mockResolvedValue("client-1");

    await hooks.open(peer);

    expect(mocks.connectCodeListener).toHaveBeenCalledWith("AB-CD", peer);
    expect(peer.close).not.toHaveBeenCalled();
  });

  it("sends an error and closes when the connection fails", async () => {
    const peer = makePeer({
      id: "p-fail",
      headers: { authorization: "BAD" },
    });
    mocks.connectCodeListener.mockRejectedValue({
      statusMessage: "Invalid code",
    });

    await hooks.open(peer);

    expect(peer.send).toHaveBeenCalledWith(
      JSON.stringify({ type: "error", value: "Invalid code" }),
    );
    expect(peer.close).toHaveBeenCalled();
  });

  it("cleans up the listener when the peer disconnects", async () => {
    const peer = makePeer({
      id: "p-close",
      headers: { authorization: "AB-CD" },
    });
    mocks.connectCodeListener.mockResolvedValue("client-1");
    mocks.disconnectCodeListener.mockResolvedValue(undefined);

    await hooks.open(peer);
    await hooks.close(peer, {});

    expect(mocks.disconnectCodeListener).toHaveBeenCalledWith("client-1");
  });
});
