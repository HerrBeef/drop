// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

import PostInstall from "./PostInstall.vue";

describe("GameOptions/PostInstall", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
  });

  const createModel = (overrides = {}) => ({
    launchTemplate: "{}",
    overrideProtonPath: "",
    overrideHandler: undefined,
    enableUpdates: true,
    manualLaunchExecutable: false,
    ...overrides,
  });

  it("renders the post-install scripts heading", () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1", versionId: "v1" },
    });
    expect(wrapper.text()).toContain("Post-install scripts");
  });

  it("renders the description", () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1", versionId: "v1" },
    });
    expect(wrapper.text()).toContain("Review each command before running");
  });

  it("shows loading state initially", () => {
    mocks.invoke.mockImplementation(() => new Promise(() => {}));
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1", versionId: "v1" },
    });
    expect(wrapper.text()).toContain("Loading scripts");
  });

  it("shows empty state when no scripts", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1", versionId: "v1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("No pending post-install scripts");
  });

  it("shows error state on failure", async () => {
    mocks.invoke.mockRejectedValue(new Error("Failed to fetch"));
    const wrapper = mount(PostInstall, {
      props: { modelValue: createModel(), gameId: "game-1", versionId: "v1" },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });
});
