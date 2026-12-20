import { describe, it, expect, beforeEach, vi } from "vitest";
import { makePeer } from "~/tests/helpers";
import handler from "./ws.get";

const mocks = vi.hoisted(() => ({
  connectCodeListener: vi.fn(),
}));

vi.mock("~/server/internal/clients/handler", () => ({
  default: { connectCodeListener: mocks.connectCodeListener },
}));

type Peer = ReturnType<typeof makePeer>;
const hooks = handler as unknown as {
  open: (peer: Peer) => Promise<void>;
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
    mocks.connectCodeListener.mockResolvedValue(undefined);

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
});
