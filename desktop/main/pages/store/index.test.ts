// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  convertFileSrc: vi.fn((path: string, protocol: string) => `mock://${protocol}/${path}`),
  route: { query: {} as Record<string, string> },
}));

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: mocks.convertFileSrc,
}));

vi.stubGlobal("useRoute", () => mocks.route);

import StorePage from "./index.vue";

describe("pages/store/index", () => {
  beforeEach(() => {
    mocks.convertFileSrc.mockClear();
    mocks.route.query = {};
  });

  it("renders an iframe", () => {
    const wrapper = mount(StorePage);
    expect(wrapper.find("iframe").exists()).toBe(true);
  });

  it("calls convertFileSrc for the store URL", () => {
    mount(StorePage);
    expect(mocks.convertFileSrc).toHaveBeenCalledWith("dummyvalue", "server");
  });

  it("uses store path when no gameId", () => {
    const wrapper = mount(StorePage);
    const iframe = wrapper.find("iframe");
    expect(iframe.attributes("src")).toContain("store");
  });

  it("uses store/gameId path when gameId is provided", () => {
    mocks.route.query = { gameId: "game-123" };
    const wrapper = mount(StorePage);
    const iframe = wrapper.find("iframe");
    expect(iframe.attributes("src")).toContain("store/game-123");
  });

  it("applies grow and full-size classes to iframe", () => {
    const wrapper = mount(StorePage);
    const classes = wrapper.find("iframe").classes();
    expect(classes).toContain("grow");
    expect(classes).toContain("w-full");
    expect(classes).toContain("h-full");
  });
});
