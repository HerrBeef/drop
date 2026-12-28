// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

import PostInstall from "./PostInstall.vue";

describe("GameOptions/PostInstall", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.listen.mockResolvedValue(vi.fn()); // Return unlisten function
  });

  const createModel = (overrides = {}) => ({
    launchTemplate: "{}",
    overrideProtonPath: "",
    overrideHandler: undefined,
    enableUpdates: true,
    manualLaunchExecutable: false,
    ...overrides,
  });

  it("renders the post-install scripts heading", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("Post-install scripts");
  });

  it("renders the description", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("Review each command before running");
  });

  it("shows empty state when no scripts", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("No pending post-install scripts");
  });

  it("shows error state on failure", async () => {
    mocks.invoke.mockRejectedValue(new Error("Failed to fetch"));
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });

  it("calls fetch_pending_post_install_scripts on mount", async () => {
    mocks.invoke.mockResolvedValue([]);
    mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.invoke).toHaveBeenCalledWith(
      "fetch_pending_post_install_scripts",
      { gameId: "game-1" },
    );
  });

  it("registers a listen handler on mount", async () => {
    mocks.invoke.mockResolvedValue([]);
    mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.listen).toHaveBeenCalled();
  });
});
