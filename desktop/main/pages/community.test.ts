// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CommunityPage from "./community.vue";

describe("pages/community", () => {
  it("renders the under construction message", () => {
    const wrapper = mount(CommunityPage);
    expect(wrapper.text()).toContain("Under construction");
  });

  it("renders the explanation text", () => {
    const wrapper = mount(CommunityPage);
    expect(wrapper.text()).toContain("This page hasn't been implemented yet.");
  });

  it("renders a wrench icon", () => {
    const wrapper = mount(CommunityPage);
    expect(wrapper.find("svg").exists()).toBe(true);
  });
});
