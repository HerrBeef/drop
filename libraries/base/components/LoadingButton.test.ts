// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import LoadingButton from "./LoadingButton.vue";

describe("LoadingButton", () => {
  it("renders a button element", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false },
      slots: { default: "Click me" },
    });
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("renders slot content when not loading", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false },
      slots: { default: "Click me" },
    });
    expect(wrapper.text()).toContain("Click me");
  });

  it("shows loading spinner when loading", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: true },
      slots: { default: "Click me" },
    });
    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.find("svg").exists()).toBe(true);
    expect(wrapper.text()).toContain("Loading...");
  });

  it("hides slot content when loading", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: true },
      slots: { default: "Click me" },
    });
    expect(wrapper.text()).not.toContain("Click me");
  });

  it("applies disabled attribute when disabled", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false, disabled: true },
      slots: { default: "Click me" },
    });
    expect(wrapper.find("button").attributes("disabled")).toBeDefined();
  });

  it("does not apply disabled attribute when not disabled", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false, disabled: false },
      slots: { default: "Click me" },
    });
    expect(wrapper.find("button").attributes("disabled")).toBeUndefined();
  });

  it("applies default style classes", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false },
      slots: { default: "Click me" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-blue-600"))).toBe(true);
  });

  it("applies disabled style classes when disabled", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false, disabled: true },
      slots: { default: "Click me" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("text-zinc-400"))).toBe(true);
  });

  it("supports style=none variant", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false, style: "none" },
      slots: { default: "Click me" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-blue-600"))).toBe(false);
  });

  it("has type=submit", () => {
    const wrapper = mount(LoadingButton, {
      props: { loading: false },
      slots: { default: "Click me" },
    });
    expect(wrapper.find("button").attributes("type")).toBe("submit");
  });
});
