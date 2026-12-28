// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  definePageMeta: vi.fn(),
  route: { query: {} as Record<string, string> },
}));

vi.stubGlobal("definePageMeta", mocks.definePageMeta);
vi.stubGlobal("useRoute", () => mocks.route);

import AuthFailedPage from "./failed.vue";

describe("pages/auth/failed", () => {
  beforeEach(() => {
    mocks.definePageMeta.mockClear();
    mocks.route.query = {};
  });

  const globalStubs = {
    NuxtLink: { template: "<a><slot /></a>" },
  };

  it("renders the authentication failed heading", () => {
    const wrapper = mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Authentication failed");
  });

  it("displays default error message when no query param", () => {
    const wrapper = mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("An unknown error occurred");
  });

  it("displays error message from query param", () => {
    mocks.route.query = { error: "Invalid token" };
    const wrapper = mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Invalid token");
  });

  it("renders a link back to /auth", () => {
    const wrapper = mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Back to authentication");
  });

  it("renders an error icon", () => {
    const wrapper = mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("calls definePageMeta with mini layout", () => {
    mount(AuthFailedPage, {
      global: { stubs: globalStubs },
    });
    expect(mocks.definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
