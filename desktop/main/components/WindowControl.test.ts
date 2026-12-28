// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  getCurrentWindow: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: mocks.getCurrentWindow,
}));

import WindowControl from "./WindowControl.vue";

describe("WindowControl", () => {
  const mockWindow = {
    isMinimizable: vi.fn(),
    close: vi.fn(),
    minimize: vi.fn(),
  };

  const globalStubs = {
    HeaderButton: {
      template: "<button @click=\"$emit('click')\"><slot /></button>",
      emits: ["click"],
    },
  };

  beforeEach(() => {
    mocks.getCurrentWindow.mockReturnValue(mockWindow);
    mockWindow.isMinimizable.mockResolvedValue(true);
    mockWindow.close.mockClear();
    mockWindow.minimize.mockClear();
  });

  async function mountWithSuspense() {
    const wrapper = mount({
      components: { WindowControl },
      template: "<Suspense><WindowControl /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    return wrapper;
  }

  it("renders close button", async () => {
    const wrapper = await mountWithSuspense();
    const buttons = wrapper.findAll("button");
    expect(buttons.length).toBeGreaterThanOrEqual(1);
  });

  it("renders minimise button when window is minimizable", async () => {
    mockWindow.isMinimizable.mockResolvedValue(true);
    const wrapper = await mountWithSuspense();
    const buttons = wrapper.findAll("button");
    expect(buttons.length).toBe(2);
  });

  it("does not render minimise button when window is not minimizable", async () => {
    mockWindow.isMinimizable.mockResolvedValue(false);
    const wrapper = await mountWithSuspense();
    const buttons = wrapper.findAll("button");
    expect(buttons.length).toBe(1);
  });

  it("calls window.close() when close button is clicked", async () => {
    const wrapper = await mountWithSuspense();
    const buttons = wrapper.findAll("button");
    await buttons[buttons.length - 1].trigger("click");
    expect(mockWindow.close).toHaveBeenCalled();
  });

  it("calls window.minimize() when minimise button is clicked", async () => {
    mockWindow.isMinimizable.mockResolvedValue(true);
    const wrapper = await mountWithSuspense();
    const buttons = wrapper.findAll("button");
    await buttons[0].trigger("click");
    expect(mockWindow.minimize).toHaveBeenCalled();
  });
});
