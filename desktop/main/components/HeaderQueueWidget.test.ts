// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import HeaderQueueWidget from "./HeaderQueueWidget.vue";

describe("HeaderQueueWidget", () => {
  const NuxtLinkStub = {
    template: "<a><slot /></a>",
    props: ["to"],
  };

  it("renders a NuxtLink to /queue", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
    });
    expect(wrapper.find("a").exists()).toBe(true);
  });

  it("renders a download icon", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
    });
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("applies zinc-600 icon color when no object", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      props: { object: undefined },
    });
    const svg = wrapper.find("svg");
    expect(svg.classes().some((c) => c.includes("text-zinc-600"))).toBe(true);
  });

  it("applies white icon color when object is present", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      props: {
        object: {
          meta: { id: "game-1", version: "1.0", downloadType: "Game" },
          status: "downloading",
          dl_progress: 0.5,
          dl_current: 500,
          dl_max: 1000,
          disk_progress: null,
          disk_current: 0,
          disk_max: 0,
        },
      },
    });
    const svg = wrapper.find("svg");
    expect(svg.classes().some((c) => c.includes("text-white"))).toBe(true);
  });

  it("renders progress bar when dl_progress is set", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      props: {
        object: {
          meta: { id: "game-1", version: "1.0", downloadType: "Game" },
          status: "downloading",
          dl_progress: 0.5,
          dl_current: 500,
          dl_max: 1000,
          disk_progress: null,
          disk_current: 0,
          disk_max: 0,
        },
      },
    });
    const progressBar = wrapper.find(".bg-blue-600");
    expect(progressBar.exists()).toBe(true);
  });

  it("calculates progress bar width from dl_progress", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      props: {
        object: {
          meta: { id: "game-1", version: "1.0", downloadType: "Game" },
          status: "downloading",
          dl_progress: 0.5,
          dl_current: 500,
          dl_max: 1000,
          disk_progress: null,
          disk_current: 0,
          disk_max: 0,
        },
      },
    });
    const progressBar = wrapper.find(".bg-blue-600");
    const style = progressBar.attributes("style");
    // 0.5 * 99 + 1 = 50.5%
    expect(style).toContain("50.5%");
  });

  it("does not render progress bar when dl_progress is null", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
      props: {
        object: {
          meta: { id: "game-1", version: "1.0", downloadType: "Game" },
          status: "queued",
          dl_progress: null,
          dl_current: 0,
          dl_max: 1000,
          disk_progress: null,
          disk_current: 0,
          disk_max: 0,
        },
      },
    });
    const progressBar = wrapper.find(".bg-blue-600");
    expect(progressBar.exists()).toBe(false);
  });

  it("applies correct link classes", () => {
    const wrapper = mount(HeaderQueueWidget, {
      global: { stubs: { NuxtLink: NuxtLinkStub } },
    });
    const classes = wrapper.find("a").classes();
    expect(classes.some((c) => c.includes("bg-zinc-900"))).toBe(true);
    expect(classes.some((c) => c.includes("hover:bg-zinc-800"))).toBe(true);
    expect(classes).toContain("rounded-sm");
  });
});
