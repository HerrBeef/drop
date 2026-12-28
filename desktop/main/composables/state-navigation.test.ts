import { describe, it, expect, vi, beforeEach } from "vitest";
import { AppStatus } from "~/types";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => {
  const invoke = vi.fn();
  const listen = vi.fn();
  const push = vi.fn();
  const createModal = vi.fn();

  (globalThis as Record<string, unknown>).createModal = createModal;
  (globalThis as Record<string, unknown>).ModalType = {
    Confirmation: 0,
    Notification: 1,
    TextInput: 2,
  };
  (globalThis as Record<string, unknown>).useRouter = () => ({
    push,
  });
  (globalThis as Record<string, unknown>).useAppState = () =>
    (globalThis as Record<string, unknown>).useState("state");

  return { invoke, listen, push, createModal };
});

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

describe("setupHooks", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMockState();
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.push.mockClear();
    mocks.createModal.mockClear();
  });

  it("registers listeners for auth and download events", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const eventNames = mocks.listen.mock.calls.map((c) => c[0]);
    expect(eventNames).toContain("auth/processing");
    expect(eventNames).toContain("auth/failed");
    expect(eventNames).toContain("auth/finished");
    expect(eventNames).toContain("download_error");
    expect(eventNames).toContain("launch_external_error");
  });

  it("navigates to /auth/processing on auth/processing", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const call = mocks.listen.mock.calls.find(
      (c) => c[0] === "auth/processing",
    );
    call![1]({ payload: null });
    expect(mocks.push).toHaveBeenCalledWith("/auth/processing");
  });

  it("navigates to /auth/failed with encoded error on auth/failed", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const call = mocks.listen.mock.calls.find((c) => c[0] === "auth/failed");
    call![1]({ payload: "invalid token & expired" });
    expect(mocks.push).toHaveBeenCalledWith(
      `/auth/failed?error=${encodeURIComponent("invalid token & expired")}`,
    );
  });

  it("navigates to /library and fetches state on auth/finished", async () => {
    const { setupHooks } = await import("./state-navigation");
    const mockState = { status: AppStatus.SignedIn, umuState: "NotNeeded" };
    mocks.invoke.mockResolvedValue(JSON.stringify(mockState));

    setupHooks();
    const call = mocks.listen.mock.calls.find((c) => c[0] === "auth/finished");
    await call![1]({ payload: null });

    expect(mocks.push).toHaveBeenCalledWith("/library");
    expect(mocks.invoke).toHaveBeenCalledWith("fetch_state");
  });

  it("shows a notification modal on download_error", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const call = mocks.listen.mock.calls.find(
      (c) => c[0] === "download_error",
    );
    call![1]({ payload: "disk full" });

    expect(mocks.createModal).toHaveBeenCalledOnce();
    const [type, data] = mocks.createModal.mock.calls[0];
    expect(type).toBe(1);
    expect(data.title).toContain("error while downloading");
    expect(data.description).toContain("disk full");
  });

  it("shows a confirmation modal on launch_external_error", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const call = mocks.listen.mock.calls.find(
      (c) => c[0] === "launch_external_error",
    );
    call![1]({ payload: "game-123" });

    expect(mocks.createModal).toHaveBeenCalledOnce();
    const [type, data] = mocks.createModal.mock.calls[0];
    expect(type).toBe(0);
    expect(data.title).toBe("Did something go wrong?");
  });

  it("invokes open_process_logs on confirm in launch_external_error", async () => {
    const { setupHooks } = await import("./state-navigation");
    mocks.invoke.mockResolvedValue(undefined);
    setupHooks();
    const call = mocks.listen.mock.calls.find(
      (c) => c[0] === "launch_external_error",
    );
    call![1]({ payload: "game-123" });

    const callback = mocks.createModal.mock.calls[0][2];
    const close = vi.fn();
    await callback("confirm", close);

    expect(mocks.invoke).toHaveBeenCalledWith("open_process_logs", {
      gameId: "game-123",
    });
    expect(close).toHaveBeenCalled();
  });

  it("does not invoke open_process_logs on cancel", async () => {
    const { setupHooks } = await import("./state-navigation");
    setupHooks();
    const call = mocks.listen.mock.calls.find(
      (c) => c[0] === "launch_external_error",
    );
    call![1]({ payload: "game-123" });

    const callback = mocks.createModal.mock.calls[0][2];
    const close = vi.fn();
    await callback("cancel", close);

    expect(mocks.invoke).not.toHaveBeenCalledWith(
      "open_process_logs",
      expect.anything(),
    );
    expect(close).toHaveBeenCalled();
  });
});

describe("initialNavigation", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMockState();
    mocks.push.mockClear();
  });

  it("throws when state is undefined", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    expect(() => initialNavigation(state)).toThrow("App state not valid");
  });

  it("navigates to /setup when NotConfigured", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = { status: AppStatus.NotConfigured, umuState: "NotNeeded" };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith({ path: "/setup" });
  });

  it("navigates to /auth when SignedOut", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = { status: AppStatus.SignedOut, umuState: "NotNeeded" };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith("/auth");
  });

  it("navigates to /auth/signedout when SignedInNeedsReauth", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = {
      status: AppStatus.SignedInNeedsReauth,
      umuState: "NotNeeded",
    };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith("/auth/signedout");
  });

  it("navigates to /error/serverunavailable when ServerUnavailable", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = {
      status: AppStatus.ServerUnavailable,
      umuState: "NotNeeded",
    };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith("/error/serverunavailable");
  });

  it("navigates to /library when SignedIn", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = { status: AppStatus.SignedIn, umuState: "NotNeeded" };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith("/library");
  });

  it("navigates to /library when Offline", async () => {
    const { initialNavigation } = await import("./state-navigation");
    const { useAppState } = await import("./app-state");
    const state = useAppState();
    state.value = { status: AppStatus.Offline, umuState: "NotNeeded" };
    initialNavigation(state);
    expect(mocks.push).toHaveBeenCalledWith("/library");
  });
});
