// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import HeaderButton from "./HeaderButton.vue";

describe("HeaderButton", () => {
  it("renders a button element", () => {
    const wrapper = mount(HeaderButton);
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("renders slot content", () => {
    const wrapper = mount(HeaderButton, {
      slots: { default: "<span>Icon</span>" },
    });
    expect(wrapper.text()).toContain("Icon");
  });

  it("applies transition class", () => {
    const wrapper = mount(HeaderButton);
    expect(wrapper.find("button").classes()).toContain("transition");
  });

  it("applies hover classes", () => {
    const wrapper = mount(HeaderButton);
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("hover:bg-zinc-800"))).toBe(true);
    expect(classes.some((c) => c.includes("hover:text-zinc-100"))).toBe(true);
  });

  it("has aspect-square class", () => {
    const wrapper = mount(HeaderButton);
    expect(wrapper.find("button").classes()).toContain("aspect-square");
  });

  it("forwards click events", async () => {
    const wrapper = mount(HeaderButton);
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("click")).toBeTruthy();
  });
});
