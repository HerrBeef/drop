// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import LibraryIndexPage from "./index.vue";

describe("pages/library/index", () => {
  it("renders the select a game heading", () => {
    const wrapper = mount(LibraryIndexPage);
    expect(wrapper.text()).toContain("Select a game");
  });

  it("renders the description text", () => {
    const wrapper = mount(LibraryIndexPage);
    expect(wrapper.text()).toContain("Choose a game from your library");
  });

  it("renders a rocket icon", () => {
    const wrapper = mount(LibraryIndexPage);
    expect(wrapper.find("svg").exists()).toBe(true);
  });
});
