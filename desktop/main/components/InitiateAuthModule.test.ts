// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

import InitiateAuthModule from "./InitiateAuthModule.vue";

describe("InitiateAuthModule", () => {
  const globalStubs = {
    Logo: { template: "<svg class=\"logo\" />" },
    NuxtLink: { template: "<a><slot /></a>" },
    ArrowTopRightOnSquareIcon: { template: "<svg class=\"arrow-icon\" />" },
  };

  it("renders the Logo", () => {
    const wrapper = mount(InitiateAuthModule, {
      global: { stubs: globalStubs },
      slots: { default: "<p>Content</p>" },
    });
    expect(wrapper.find(".logo").exists()).toBe(true);
  });

  it("renders slot content", () => {
    const wrapper = mount(InitiateAuthModule, {
      global: { stubs: globalStubs },
      slots: { default: "<p>Sign in content</p>" },
    });
    expect(wrapper.text()).toContain("Sign in content");
  });

  it("renders sign in button when not loading", () => {
    const wrapper = mount(InitiateAuthModule, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Sign in with your browser");
  });

  it("renders a link to use a code", () => {
    const wrapper = mount(InitiateAuthModule, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Use a code");
  });

  it("has a grid layout", () => {
    const wrapper = mount(InitiateAuthModule, {
      global: { stubs: globalStubs },
    });
    const classes = wrapper.find("div").classes();
    expect(classes).toContain("grid");
  });
});
