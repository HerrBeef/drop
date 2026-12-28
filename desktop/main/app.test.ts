// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  useAppState: vi.fn(),
  useAutoSync: vi.fn(() => ({
    setupListener: vi.fn(),
    syncNeeded: ref(false),
    enabled: ref(true),
  })),
  setupHooks: vi.fn(),
  initialNavigation: vi.fn(),
  useHead: vi.fn(),
  createError: vi.fn((opts) => new Error(opts.statusMessage)),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

vi.stubGlobal("useRouter", mocks.useRouter);
vi.stubGlobal("useHead", mocks.useHead);
vi.stubGlobal("createError", mocks.createError);

// Mock the composables that app.vue imports
vi.mock("~/composables/app-state.js", () => ({
  useAppState: mocks.useAppState,
}));
vi.mock("~/composables/state-navigation.js", () => ({
  setupHooks: mocks.setupHooks,
  initialNavigation: mocks.initialNavigation,
}));
vi.mock("~/composables/auto-sync.js", () => ({
  useAutoSync: mocks.useAutoSync,
}));
vi.mock("~/composables/downloads.js", () => ({}));

import App from "./app.vue";

describe("app.vue", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.setupHooks.mockClear();
    mocks.initialNavigation.mockClear();
    mocks.useHead.mockClear();
    mocks.useAppState.mockReturnValue(ref(undefined));
  });

  const globalStubs = {
    NuxtLoadingIndicator: { template: "<div class=\"loading-indicator\" />" },
    NuxtLayout: { template: "<div><slot /></div>" },
    NuxtPage: { template: "<div class=\"nuxt-page\" />" },
    ModalStack: { template: "<div class=\"modal-stack\" />" },
  };

  it("renders NuxtLoadingIndicator", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    const wrapper = mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.find(".loading-indicator").exists()).toBe(true);
  });

  it("renders NuxtLayout with NuxtPage and ModalStack", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    const wrapper = mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrapper.find(".nuxt-page").exists()).toBe(true);
    expect(wrapper.find(".modal-stack").exists()).toBe(true);
  });

  it("calls fetch_state on mount", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.invoke).toHaveBeenCalledWith("fetch_state");
  });

  it("registers update_state listener", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    const eventNames = mocks.listen.mock.calls.map((c) => c[0]);
    expect(eventNames).toContain("update_state");
  });

  it("registers window_visibility_change listener", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    const eventNames = mocks.listen.mock.calls.map((c) => c[0]);
    expect(eventNames).toContain("window_visibility_change");
  });

  it("calls setupHooks on mount", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.setupHooks).toHaveBeenCalled();
  });

  it("calls initialNavigation on mount", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.initialNavigation).toHaveBeenCalled();
  });

  it("calls useHead with title", async () => {
    mocks.invoke.mockResolvedValue(JSON.stringify({ status: "SignedIn", umuState: "NotNeeded" }));
    mount({
      components: { App },
      template: "<Suspense><App /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.useHead).toHaveBeenCalledWith({ title: "Headwater" });
  });
});
