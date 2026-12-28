// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

import LibraryPage from "./library.vue";

describe("pages/library", () => {
  const globalStubs = {
    LibrarySearch: { template: "<div class=\"library-search\">Search</div>" },
    NuxtPage: { template: "<div class=\"nuxt-page\">Page</div>" },
    NuxtErrorBoundary: {
      template: "<div><slot /></div>",
    },
  };

  it("renders the LibrarySearch sidebar", () => {
    const wrapper = mount(LibraryPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".library-search").exists()).toBe(true);
  });

  it("renders the NuxtPage outlet", () => {
    const wrapper = mount(LibraryPage, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".nuxt-page").exists()).toBe(true);
  });

  it("has a sidebar with correct width class", () => {
    const wrapper = mount(LibraryPage, {
      global: { stubs: globalStubs },
    });
    const sidebar = wrapper.find(".w-72");
    expect(sidebar.exists()).toBe(true);
  });

  it("applies correct layout classes", () => {
    const wrapper = mount(LibraryPage, {
      global: { stubs: globalStubs },
    });
    const classes = wrapper.find("div").classes();
    expect(classes).toContain("flex");
    expect(classes).toContain("flex-row");
    expect(classes).toContain("h-full");
  });
});
