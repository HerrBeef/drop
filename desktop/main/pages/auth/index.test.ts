// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.stubGlobal("definePageMeta", vi.fn());

import AuthIndexPage from "./index.vue";

describe("pages/auth/index", () => {
  const globalStubs = {
    InitiateAuthModule: {
      template: "<div class=\"auth-module\"><slot /></div>",
    },
  };

  it("renders the sign-in heading", () => {
    const wrapper = mount(AuthIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Sign in to Headwater");
  });

  it("renders the description text", () => {
    const wrapper = mount(AuthIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("sign in to your Headwater instance");
  });

  it("wraps content in InitiateAuthModule", () => {
    const wrapper = mount(AuthIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".auth-module").exists()).toBe(true);
  });

  it("calls definePageMeta with mini layout", () => {
    mount(AuthIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
