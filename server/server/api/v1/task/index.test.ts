import { describe, it, expect, beforeEach, vi } from "vitest";
import { makePeer } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
  disconnectAll: vi.fn(),
}));

vi.mock("~/server/internal/tasks", () => ({
  default: {
    connect: mocks.connect,
    disconnectAll: mocks.disconnectAll,
  },
}));

type Peer = ReturnType<typeof makePeer>;
const hooks = handler as unknown as {
  open: (peer: Peer) => Promise<void>;
  message: (peer: Peer, message: { text: () => string }) => void;
  close: (peer: Peer, details?: unknown) => void;
};

describe("WS /api/v1/task", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects peers without a request", async () => {
    const peer = makePeer({ id: "p-unauth", withRequest: false });
    await hooks.open(peer);
    expect(peer.send).toHaveBeenCalledWith("unauthenticated");
  });

  it("acknowledges new connections", async () => {
    const peer = makePeer({ id: "p-open" });
    await hooks.open(peer);
    expect(peer.send).toHaveBeenCalledWith("connect");
  });

  it("connects the peer to a task on connect/<id> messages", async () => {
    const peer = makePeer({ id: "p-connect" });
    await hooks.open(peer);

    hooks.message(peer, { text: () => "connect/task-1" });

    expect(mocks.connect).toHaveBeenCalledWith(
      "p-connect",
      "task-1",
      peer,
      expect.objectContaining({ headers: expect.any(Headers) }),
    );
  });

  it("ignores messages from peers that never opened", () => {
    const peer = makePeer({ id: "p-stranger" });
    hooks.message(peer, { text: () => "connect/task-1" });
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("ignores non-connect messages", async () => {
    const peer = makePeer({ id: "p-msg" });
    await hooks.open(peer);
    hooks.message(peer, { text: () => "something-else" });
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("disconnects all tasks when the peer closes", async () => {
    const peer = makePeer({ id: "p-close" });
    await hooks.open(peer);
    hooks.close(peer);
    expect(mocks.disconnectAll).toHaveBeenCalledWith("p-close");
  });

  it("ignores closes for unknown peers", () => {
    const peer = makePeer({ id: "p-unknown" });
    hooks.close(peer);
    expect(mocks.disconnectAll).not.toHaveBeenCalled();
  });
});
