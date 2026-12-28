// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  definePageMeta: vi.fn(),
  reload: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.stubGlobal("definePageMeta", mocks.definePageMeta);

// Mock location.reload
Object.defineProperty(window, "location", {
  value: { reload: mocks.reload },
  writable: true,
});

import ServerUnavailablePage from "./serverunavailable.vue";

describe("pages/error/serverunavailable", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.definePageMeta.mockClear();
    mocks.reload.mockClear();
  });

  it("renders the error title", () => {
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(wrapper.text()).toContain("Server is unavailable");
  });

  it("renders the explanation text", () => {
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(wrapper.text()).toContain("unable to contact your Headwater instance");
  });

  it("renders a retry button", () => {
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(wrapper.text()).toContain("Retry");
  });

  it("renders a link to setup", () => {
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(wrapper.text()).toContain("Connect to different instance");
  });

  it("calls definePageMeta with mini layout", () => {
    mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(mocks.definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });

  it("calls retry_connect and reloads on retry click", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });

    const retryButton = wrapper.findAll("button").find((b) => b.text().includes("Retry"));
    expect(retryButton).toBeDefined();
    await retryButton!.trigger("click");

    expect(mocks.invoke).toHaveBeenCalledWith("retry_connect");
    expect(mocks.reload).toHaveBeenCalled();
  });

  it("renders footer with documentation links", () => {
    const wrapper = mount(ServerUnavailablePage, {
      global: {
        stubs: {
          NuxtLink: { template: "<a><slot /></a>" },
          Logo: { template: "<svg />" },
        },
      },
    });
    expect(wrapper.text()).toContain("Documentation");
    expect(wrapper.text()).toContain("Troubleshooting");
    expect(wrapper.text()).toContain("Switch instance");
  });
});
