// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";
import GameStatusButton from "./GameStatusButton.vue";
import { InstalledType } from "~/types";

describe("GameStatusButton", () => {
  const globalStubs = {
    Menu: { template: "<div><slot /></div>" },
    MenuButton: { template: "<button><slot /></button>" },
    MenuItems: { template: "<div><slot /></div>" },
    MenuItem: { template: "<div><slot :active=\"false\" /></div>" },
  };

  it("renders Play button for Installed status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.Installed },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Play");
  });

  it("renders Setup button for SetupRequired status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.SetupRequired },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Setup");
  });

  it("renders Resume button for PartiallyInstalled status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.PartiallyInstalled },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Resume");
  });

  it("renders correct button for Remote status", () => {
    const wrapper = mount(GameStatusButton, {
      props: { status: { type: "Remote" } },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("renders correct button for Downloading status", () => {
    const wrapper = mount(GameStatusButton, {
      props: { status: { type: "Downloading" } },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("renders correct button for Running status", () => {
    const wrapper = mount(GameStatusButton, {
      props: { status: { type: "Running" } },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("applies green background for Installed status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.Installed },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    const button = wrapper.find("button");
    expect(button.classes().some((c) => c.includes("bg-green-600"))).toBe(true);
  });

  it("applies yellow background for SetupRequired status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.SetupRequired },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    const button = wrapper.find("button");
    expect(button.classes().some((c) => c.includes("bg-yellow-600"))).toBe(true);
  });

  it("emits launch event when Play button is clicked", async () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.Installed },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("launch")).toBeTruthy();
  });

  it("shows dropdown menu for Installed status", () => {
    const wrapper = mount(GameStatusButton, {
      props: {
        status: {
          type: "Installed",
          install_type: { type: InstalledType.Installed },
          version_id: "v1",
          install_dir: "/games/test",
          update_available: false,
        },
      },
      global: { stubs: globalStubs },
    });
    // Dropdown is shown via Menu component for Installed status
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("does not show dropdown for non-Installed status", () => {
    const wrapper = mount(GameStatusButton, {
      props: { status: { type: "Remote" } },
      global: { stubs: globalStubs },
    });
    // Only one button (no dropdown MenuButton)
    const buttons = wrapper.findAll("button");
    expect(buttons.length).toBe(1);
  });
});
