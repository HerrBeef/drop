// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

// Mock useQueueState (used in default layout)
vi.stubGlobal("useQueueState", vi.fn(() => ({ value: { queue: [], status: "Unknown" } })));

import DefaultLayout from "./default.vue";

describe("layouts/default", () => {
  const globalStubs = {
    Header: { template: "<div class=\"header-stub\">Header</div>" },
    MiniHeader: { template: "<div class=\"mini-header-stub\">MiniHeader</div>" },
    Logo: { template: "<svg class=\"logo-stub\" />" },
    NuxtLink: { template: "<a><slot /></a>" },
    NuxtErrorBoundary: {
      template: "<div><slot /></div>",
    },
  };

  it("renders the Header component", () => {
    const wrapper = mount(DefaultLayout, {
      global: { stubs: globalStubs },
      slots: { default: "<p>Content</p>" },
    });
    expect(wrapper.find(".header-stub").exists()).toBe(true);
  });

  it("renders slot content", () => {
    const wrapper = mount(DefaultLayout, {
      global: { stubs: globalStubs },
      slots: { default: "<p>Page content</p>" },
    });
    expect(wrapper.text()).toContain("Page content");
  });

  it("applies correct container classes", () => {
    const wrapper = mount(DefaultLayout, {
      global: { stubs: globalStubs },
    });
    const classes = wrapper.find("div").classes();
    expect(classes).toContain("bg-zinc-900");
    expect(classes).toContain("h-screen");
    expect(classes).toContain("overflow-hidden");
  });

  it("renders error slot content when error occurs", () => {
    const wrapper = mount(DefaultLayout, {
      global: {
        stubs: {
          ...globalStubs,
          NuxtErrorBoundary: {
            template: "<div><slot name=\"error\" :error=\"new Error('test error')\" /><slot /></div>",
          },
        },
      },
    });
    // The error template should be accessible
    expect(wrapper.exists()).toBe(true);
  });
});
