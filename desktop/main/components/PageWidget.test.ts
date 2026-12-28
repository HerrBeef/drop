// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import PageWidget from "./PageWidget.vue";

describe("PageWidget", () => {
  const NuxtLinkStub = {
    template: "<a><slot /></a>",
    props: ["to"],
  };

  it("renders a NuxtLink", () => {
    const wrapper = mount(PageWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      slots: { default: "Link text" },
    });
    expect(wrapper.find("a").exists()).toBe(true);
  });

  it("renders slot content", () => {
    const wrapper = mount(PageWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      slots: { default: "Click here" },
    });
    expect(wrapper.text()).toContain("Click here");
  });

  it("applies styling classes", () => {
    const wrapper = mount(PageWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      slots: { default: "Link" },
    });
    const classes = wrapper.find("a").classes();
    expect(classes.some((c) => c.includes("bg-blue-900"))).toBe(true);
    expect(classes.some((c) => c.includes("text-zinc-100"))).toBe(true);
    expect(classes.some((c) => c.includes("rounded"))).toBe(true);
  });

  it("applies hover class", () => {
    const wrapper = mount(PageWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      slots: { default: "Link" },
    });
    const classes = wrapper.find("a").classes();
    expect(classes.some((c) => c.includes("hover:bg-blue-800"))).toBe(true);
  });
});
