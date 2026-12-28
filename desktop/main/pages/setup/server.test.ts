// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  definePageMeta: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.stubGlobal("definePageMeta", mocks.definePageMeta);

import SetupServerPage from "./server.vue";

describe("pages/setup/server", () => {
  const globalStubs = {
    Wordmark: { template: "<div class=\"wordmark\">Headwater</div>" },
  };

  it("renders the connect heading", () => {
    const wrapper = mount(SetupServerPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Connect to your Headwater instance");
  });

  it("renders the Wordmark", () => {
    const wrapper = mount(SetupServerPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".wordmark").exists()).toBe(true);
  });

  it("renders a form", () => {
    const wrapper = mount(SetupServerPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("form").exists()).toBe(true);
  });

  it("renders an address input", () => {
    const wrapper = mount(SetupServerPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("input").exists()).toBe(true);
  });

  it("renders the instance address label", () => {
    const wrapper = mount(SetupServerPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Headwater instance address");
  });
});
