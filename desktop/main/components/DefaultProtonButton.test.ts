// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

import DefaultProtonButton from "./DefaultProtonButton.vue";

describe("DefaultProtonButton", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
  });

  it("renders a button", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("renders a star icon", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("applies blue background when path matches modelValue", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: "/usr/bin/proton", path: "/usr/bin/proton" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-blue-500"))).toBe(true);
  });

  it("applies zinc background when path does not match modelValue", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: "/other/path", path: "/usr/bin/proton" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-zinc-800"))).toBe(true);
  });

  it("applies zinc background when modelValue is undefined", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-zinc-800"))).toBe(true);
  });

  it("is disabled when path is not provided", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: undefined },
    });
    expect(wrapper.find("button").attributes("disabled")).toBeDefined();
  });

  it("is not disabled when path is provided", () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });
    expect(wrapper.find("button").attributes("disabled")).toBeUndefined();
  });

  it("calls set_default invoke when clicked", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });

    await wrapper.find("button").trigger("click");
    expect(mocks.invoke).toHaveBeenCalledWith("set_default", {
      path: "/usr/bin/proton",
    });
  });

  it("emits update:modelValue when clicked", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: "/usr/bin/proton" },
    });

    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("update:modelValue")).toBeTruthy();
    expect(wrapper.emitted("update:modelValue")![0]).toEqual([
      "/usr/bin/proton",
    ]);
  });

  it("does not call invoke when path is undefined", async () => {
    const wrapper = mount(DefaultProtonButton, {
      props: { modelValue: undefined, path: undefined },
    });

    await wrapper.find("button").trigger("click");
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
