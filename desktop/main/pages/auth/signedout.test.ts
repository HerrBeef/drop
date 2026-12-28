// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.stubGlobal("definePageMeta", vi.fn());

import AuthSignedoutPage from "./signedout.vue";

describe("pages/auth/signedout", () => {
  const globalStubs = {
    InitiateAuthModule: {
      template: "<div class=\"auth-module\"><slot /></div>",
    },
  };

  it("renders the signed out heading", () => {
    const wrapper = mount(AuthSignedoutPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("You've been signed out");
  });

  it("renders the description text", () => {
    const wrapper = mount(AuthSignedoutPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("To sign back in, click below");
  });

  it("wraps content in InitiateAuthModule", () => {
    const wrapper = mount(AuthSignedoutPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".auth-module").exists()).toBe(true);
  });

  it("calls definePageMeta with mini layout", () => {
    mount(AuthSignedoutPage, {
      global: { stubs: globalStubs },
    });
    expect(definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
