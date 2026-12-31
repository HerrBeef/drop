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

import Setup from "./Setup.vue";

const pendingSetups = [
  {
    setupId: "setup-1",
    command: "setup.exe",
    platform: "Windows",
    hostPlatform: "Linux",
    installMode: "ProtonPrefix",
    position: 0,
    fingerprint: "fp-1",
    lastError: null,
  },
  {
    setupId: "setup-2",
    command: "dlc-setup.exe",
    platform: "Windows",
    hostPlatform: "Linux",
    installMode: "ProtonPrefix",
    position: 1,
    fingerprint: "fp-2",
    lastError: null,
  },
];

const mountOptions = (props: { gameId: string }) => ({
  props,
  global: {
    stubs: {
      LoadingButton: { template: "<button><slot /></button>" },
    },
  },
});

describe("GameOptions/Setup", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.listen.mockResolvedValue(vi.fn());
  });

  it("renders the setup installers heading", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("Setup installers");
  });

  it("shows empty state when no setups are pending", async () => {
    mocks.invoke.mockResolvedValue([]);
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("No pending setup installers");
  });

  it("lists pending installers in order", async () => {
    mocks.invoke.mockResolvedValue(pendingSetups);
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.text()).toContain("Installer 1");
    expect(wrapper.text()).toContain("Installer 2");
    expect(wrapper.text()).toContain("setup.exe");
    expect(wrapper.text()).toContain("dlc-setup.exe");
  });

  it("shows error state on failure", async () => {
    mocks.invoke.mockRejectedValue(new Error("Failed to fetch"));
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.find('[role="alert"]').exists()).toBe(true);
  });

  it("calls fetch_pending_setups on mount", async () => {
    mocks.invoke.mockResolvedValue([]);
    mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.invoke).toHaveBeenCalledWith("fetch_pending_setups", {
      gameId: "game-1",
    });
  });

  it("runs the whole chain via run_setup_chain", async () => {
    mocks.invoke.mockImplementation((command: string) => {
      if (command === "fetch_pending_setups") return Promise.resolve(pendingSetups);
      if (command === "run_setup_chain")
        return Promise.resolve({
          results: [
            { setupId: "setup-1", success: true, error: null },
            { setupId: "setup-2", success: true, error: null },
          ],
        });
      return Promise.reject(new Error(`unexpected command ${command}`));
    });
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));

    await wrapper.find("button").trigger("click");
    await new Promise((r) => setTimeout(r, 20));

    expect(mocks.invoke).toHaveBeenCalledWith("run_setup_chain", {
      gameId: "game-1",
    });
  });

  it("surfaces chain failures", async () => {
    mocks.invoke.mockImplementation((command: string) => {
      if (command === "fetch_pending_setups") return Promise.resolve(pendingSetups);
      if (command === "run_setup_chain")
        return Promise.resolve({
          results: [
            { setupId: "setup-1", success: true, error: null },
            { setupId: "setup-2", success: false, error: "exit code 1" },
          ],
        });
      return Promise.reject(new Error(`unexpected command ${command}`));
    });
    const wrapper = mount(Setup, mountOptions({ gameId: "game-1" }));
    await new Promise((r) => setTimeout(r, 20));

    await wrapper.find("button").trigger("click");
    await new Promise((r) => setTimeout(r, 20));

    expect(wrapper.find('[role="alert"]').text()).toContain("exit code 1");
  });
});
