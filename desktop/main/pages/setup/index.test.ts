// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.stubGlobal("definePageMeta", vi.fn());

import SetupIndexPage from "./index.vue";

describe("pages/setup/index", () => {
  const globalStubs = {
    Wordmark: { template: "<div class=\"wordmark\">Headwater</div>" },
    NuxtLink: { template: "<a><slot /></a>" },
  };

  it("renders the setup heading", () => {
    const wrapper = mount(SetupIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Let's get you set up");
  });

  it("renders the description text", () => {
    const wrapper = mount(SetupIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Headwater instance");
  });

  it("renders the Wordmark", () => {
    const wrapper = mount(SetupIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".wordmark").exists()).toBe(true);
  });

  it("renders a get started link", () => {
    const wrapper = mount(SetupIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Get started");
  });

  it("calls definePageMeta with mini layout", () => {
    mount(SetupIndexPage, {
      global: { stubs: globalStubs },
    });
    expect(definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
