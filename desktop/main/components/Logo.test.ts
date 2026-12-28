// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import Logo from "./Logo.vue";

describe("Logo", () => {
  it("renders an SVG element", () => {
    const wrapper = mount(Logo);
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("has the correct viewBox", () => {
    const wrapper = mount(Logo);
    expect(wrapper.find("svg").attributes("viewBox")).toBe("0 0 24 24");
  });

  it("applies text-blue-400 class", () => {
    const wrapper = mount(Logo);
    expect(wrapper.find("svg").classes()).toContain("text-blue-400");
  });

  it("renders mountain peak path", () => {
    const wrapper = mount(Logo);
    const paths = wrapper.findAll("path");
    expect(paths.length).toBeGreaterThanOrEqual(3);
  });

  it("uses currentColor for fill and stroke", () => {
    const wrapper = mount(Logo);
    const html = wrapper.html();
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('stroke="currentColor"');
  });
});
