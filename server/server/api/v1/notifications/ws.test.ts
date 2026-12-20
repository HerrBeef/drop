import { describe, it, expect, beforeEach, vi } from "vitest";
import { makePeer } from "~/tests/helpers";
import handler from "./ws.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  fetchAllACLs: vi.fn(),
  listen: vi.fn(),
  unlisten: vi.fn(),
  loggerInfo: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserIdACL: mocks.getUserIdACL,
    fetchAllACLs: mocks.fetchAllACLs,
  },
}));

vi.mock("~/server/internal/notifications", () => ({
  default: {
    listen: mocks.listen,
    unlisten: mocks.unlisten,
  },
}));

vi.mock("~/server/internal/logging", () => ({
  logger: { info: mocks.loggerInfo },
}));

type Peer = ReturnType<typeof makePeer>;
const hooks = handler as unknown as {
  open: (peer: Peer) => Promise<void>;
  close: (peer: Peer, details?: unknown) => Promise<void>;
};

describe("WS /api/v1/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
    mocks.fetchAllACLs.mockResolvedValue(["notifications:listen"]);
  });

  it("rejects unauthenticated peers", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    const peer = makePeer({ id: "p-noauth" });
    await hooks.open(peer);
    expect(peer.send).toHaveBeenCalledWith("unauthenticated");
    expect(mocks.listen).not.toHaveBeenCalled();
  });

  it("rejects peers without ACLs", async () => {
    mocks.fetchAllACLs.mockResolvedValue(null);
    const peer = makePeer({ id: "p-noacls" });
    await hooks.open(peer);
    expect(peer.send).toHaveBeenCalledWith("unauthenticated");
  });

  it("listens for notifications and forwards them as JSON", async () => {
    const peer = makePeer({ id: "p-listen" });
    await hooks.open(peer);

    expect(mocks.listen).toHaveBeenCalledWith(
      "user-1",
      ["notifications:listen"],
      "p-listen",
      expect.any(Function),
    );

    const callback = mocks.listen.mock.calls[0][3] as (n: unknown) => void;
    callback({ id: "n1", title: "Hello" });
    expect(peer.send).toHaveBeenCalledWith(
      JSON.stringify({ id: "n1", title: "Hello" }),
    );
  });

  it("unlistens on close", async () => {
    const peer = makePeer({ id: "p-close" });
    await hooks.open(peer);
    await hooks.close(peer);

    expect(mocks.unlisten).toHaveBeenCalledWith("user-1", "p-close");
    expect(mocks.unlisten).toHaveBeenCalledWith("system", "p-close");
  });

  it("skips closes for unknown peers", async () => {
    const peer = makePeer({ id: "p-unknown" });
    await hooks.close(peer);
    expect(mocks.unlisten).not.toHaveBeenCalled();
    expect(mocks.loggerInfo).toHaveBeenCalled();
  });
});
