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

import SettingsIndexPage from "./index.vue";

describe("pages/settings/index", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
  });

  const globalStubs = {
    Switch: {
      template: "<button role=\"switch\"><slot /></button>",
      props: ["modelValue"],
    },
  };

  it("renders the General heading", () => {
    mocks.invoke.mockResolvedValue({ autostart: false, maxDownloadThreads: 4, forceOffline: false, redistributableBehavior: "ask", postInstallBehavior: "ask" });
    const wrapper = mount(SettingsIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("General");
  });

  it("renders the autostart setting", () => {
    mocks.invoke.mockResolvedValue({ autostart: false, maxDownloadThreads: 4, forceOffline: false, redistributableBehavior: "ask", postInstallBehavior: "ask" });
    const wrapper = mount(SettingsIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Start with system");
  });

  it("renders the autostart description", () => {
    mocks.invoke.mockResolvedValue({ autostart: false, maxDownloadThreads: 4, forceOffline: false, redistributableBehavior: "ask", postInstallBehavior: "ask" });
    const wrapper = mount(SettingsIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("automatically start");
  });
});
