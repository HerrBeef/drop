// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import HeaderWidget from "./HeaderWidget.vue";

describe("HeaderWidget", () => {
  it("renders slot content", () => {
    const wrapper = mount(HeaderWidget, {
      slots: { default: "<span>Content</span>" },
    });
    expect(wrapper.text()).toContain("Content");
  });

  it("applies default background when no props", () => {
    const wrapper = mount(HeaderWidget);
    const classes = wrapper.find("div").classes();
    expect(classes.some((c) => c.includes("bg-zinc-900"))).toBe(true);
  });

  it("shows notification badge when notifications prop is set", () => {
    const wrapper = mount(HeaderWidget, {
      props: { notifications: 5 },
      slots: { default: "Icon" },
    });
    expect(wrapper.text()).toContain("5");
  });

  it("applies blue background when notifications is set", () => {
    const wrapper = mount(HeaderWidget, {
      props: { notifications: 3 },
    });
    const classes = wrapper.find("div").classes();
    expect(classes.some((c) => c.includes("bg-blue-400"))).toBe(true);
  });

  it("shows problem indicator when problem is true", () => {
    const wrapper = mount(HeaderWidget, {
      props: { problem: true },
      slots: { default: "Icon" },
    });
    expect(wrapper.text()).toContain("!");
  });

  it("applies red background when problem is true", () => {
    const wrapper = mount(HeaderWidget, {
      props: { problem: true },
    });
    const classes = wrapper.find("div").classes();
    expect(classes.some((c) => c.includes("bg-red-400"))).toBe(true);
  });

  it("does not show problem indicator when problem is false", () => {
    const wrapper = mount(HeaderWidget, {
      props: { problem: false },
    });
    expect(wrapper.text()).not.toContain("!");
  });

  it("prioritizes notifications over problem", () => {
    const wrapper = mount(HeaderWidget, {
      props: { notifications: 2, problem: true },
    });
    // Should show notification count, not "!"
    expect(wrapper.text()).toContain("2");
    expect(wrapper.text()).not.toContain("!");
  });

  it("does not show notification badge when notifications is undefined", () => {
    const wrapper = mount(HeaderWidget, {
      slots: { default: "Icon" },
    });
    // No badge div should be rendered
    const badges = wrapper.findAll("div").filter((d) =>
      d.classes().some((c) => c.includes("rounded-full")),
    );
    expect(badges.length).toBe(0);
  });

  it("applies cursor-pointer class", () => {
    const wrapper = mount(HeaderWidget);
    expect(wrapper.find("div").classes()).toContain("cursor-pointer");
  });
});
