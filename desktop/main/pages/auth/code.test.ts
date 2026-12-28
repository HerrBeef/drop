// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  definePageMeta: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.stubGlobal("definePageMeta", mocks.definePageMeta);

import AuthCodePage from "./code.vue";

describe("pages/auth/code", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.definePageMeta.mockClear();
  });

  const globalStubs = {
    NuxtLink: { template: "<a><slot /></a>" },
  };

  async function mountWithSuspense(code = "ABC123") {
    mocks.invoke.mockResolvedValue(code);
    const wrapper = mount({
      components: { AuthCodePage },
      template: "<Suspense><AuthCodePage /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    return wrapper;
  }

  it("calls auth_initiate_code on mount", async () => {
    await mountWithSuspense();
    expect(mocks.invoke).toHaveBeenCalledWith("auth_initiate_code");
  });

  it("renders the device authorization heading", async () => {
    const wrapper = await mountWithSuspense();
    expect(wrapper.text()).toContain("Device authorization");
  });

  it("displays the authorization code", async () => {
    const wrapper = await mountWithSuspense("XYZ789");
    expect(wrapper.text()).toContain("X");
    expect(wrapper.text()).toContain("Y");
    expect(wrapper.text()).toContain("Z");
  });

  it("renders instructions text", async () => {
    const wrapper = await mountWithSuspense();
    expect(wrapper.text()).toContain("Authorize client");
  });

  it("renders a link back to /auth", async () => {
    const wrapper = await mountWithSuspense();
    expect(wrapper.text()).toContain("Use a different method");
  });

  it("calls definePageMeta with mini layout", async () => {
    await mountWithSuspense();
    expect(mocks.definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
