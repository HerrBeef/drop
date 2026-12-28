// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

// Mock definePageMeta (Nuxt macro)
vi.stubGlobal("definePageMeta", vi.fn());

import IndexPage from "./index.vue";

describe("pages/index", () => {
  it("renders without crashing", () => {
    const wrapper = mount(IndexPage);
    expect(wrapper.exists()).toBe(true);
  });

  it("has an empty template", () => {
    const wrapper = mount(IndexPage);
    expect(wrapper.html()).toBe("");
  });

  it("calls definePageMeta with layout: false", () => {
    mount(IndexPage);
    expect(definePageMeta).toHaveBeenCalledWith({ layout: false });
  });
});
