// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import NewsPage from "./news.vue";

describe("pages/news", () => {
  it("renders the under construction message", () => {
    const wrapper = mount(NewsPage);
    expect(wrapper.text()).toContain("Under construction");
  });

  it("renders the explanation text", () => {
    const wrapper = mount(NewsPage);
    expect(wrapper.text()).toContain("This page hasn't been implemented yet.");
  });

  it("renders a wrench icon", () => {
    const wrapper = mount(NewsPage);
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("applies correct heading classes", () => {
    const wrapper = mount(NewsPage);
    const h1 = wrapper.find("h1");
    expect(h1.classes()).toContain("font-display");
    expect(h1.classes()).toContain("text-zinc-100");
  });
});
