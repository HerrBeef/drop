import { describe, it, expect, beforeEach, vi } from "vitest";
import { makePeer } from "~/tests/helpers";
import handler from "./ws.get";

const mocks = vi.hoisted(() => ({
  getUserIdACL: vi.fn(),
  listen: vi.fn(),
  unlisten: vi.fn(),
  loggerInfo: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { getUserIdACL: mocks.getUserIdACL },
}));

vi.mock("~/server/internal/system-data", () => ({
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

describe("WS /api/v1/admin/system-data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdACL.mockResolvedValue("user-1");
  });

  it("rejects unauthenticated peers", async () => {
    mocks.getUserIdACL.mockResolvedValue(undefined);
    const peer = makePeer({ id: "p-noauth" });
    await hooks.open(peer);
    expect(peer.send).toHaveBeenCalledWith("unauthenticated");
    expect(mocks.listen).not.toHaveBeenCalled();
  });

  it("listens for system data and forwards it as JSON", async () => {
    const peer = makePeer({ id: "p-listen" });
    await hooks.open(peer);

    expect(mocks.listen).toHaveBeenCalledWith(
      "user-1",
      "p-listen",
      expect.any(Function),
    );

    const callback = mocks.listen.mock.calls[0][2] as (d: unknown) => void;
    callback({ cpu: 42 });
    expect(peer.send).toHaveBeenCalledWith(JSON.stringify({ cpu: 42 }));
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
