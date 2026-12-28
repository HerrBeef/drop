// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  useAppState: vi.fn(),
  useObject: vi.fn((id: string) => Promise.resolve(`mock://object/${id}`)),
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    afterEach: vi.fn(),
  })),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("~/composables/app-state", () => ({
  useAppState: mocks.useAppState,
}));

// useObject is a Nuxt auto-import (global)
vi.stubGlobal("useObject", mocks.useObject);

vi.stubGlobal("useRouter", mocks.useRouter);

import HeaderUserWidget from "./HeaderUserWidget.vue";

describe("HeaderUserWidget", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.useAppState.mockClear();
    mocks.useObject.mockClear();
    mocks.invoke.mockResolvedValue("mock://server/admin");
  });

  const globalStubs = {
    Menu: { template: "<div><slot /></div>" },
    MenuButton: { template: "<button><slot /></button>" },
    MenuItems: { template: "<div><slot /></div>" },
    MenuItem: {
      template: "<div><slot :active=\"false\" /></div>",
    },
    HeaderWidget: { template: "<div><slot /></div>" },
    NuxtLink: { template: "<a><slot /></a>" },
    ChevronDownIcon: { template: "<svg />" },
  };

  async function mountWithSuspense() {
    const wrapper = mount({
      components: { HeaderUserWidget },
      template: "<Suspense><HeaderUserWidget /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    return wrapper;
  }

  it("does not render menu when no user", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedOut", umuState: "NotNeeded" }),
    );
    const wrapper = await mountWithSuspense();
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("renders user display name when signed in", async () => {
    mocks.useAppState.mockReturnValue(
      ref({
        status: "SignedIn",
        umuState: "NotNeeded",
        user: {
          id: "user-1",
          username: "testuser",
          admin: false,
          displayName: "Test User",
          profilePictureObjectId: "pic-123",
        },
      }),
    );
    const wrapper = await mountWithSuspense();
    expect(wrapper.text()).toContain("Test User");
  });

  it("calls useObject for profile picture", async () => {
    mocks.useAppState.mockReturnValue(
      ref({
        status: "SignedIn",
        umuState: "NotNeeded",
        user: {
          id: "user-1",
          username: "testuser",
          admin: false,
          displayName: "Test User",
          profilePictureObjectId: "pic-123",
        },
      }),
    );
    await mountWithSuspense();
    expect(mocks.useObject).toHaveBeenCalledWith("pic-123");
  });

  it("calls gen_drop_url for admin URL", async () => {
    mocks.useAppState.mockReturnValue(
      ref({
        status: "SignedIn",
        umuState: "NotNeeded",
        user: {
          id: "user-1",
          username: "testuser",
          admin: true,
          displayName: "Test User",
          profilePictureObjectId: "pic-123",
        },
      }),
    );
    await mountWithSuspense();
    expect(mocks.invoke).toHaveBeenCalledWith("gen_drop_url", {
      path: "/admin",
    });
  });

  it("calls useObject with empty string when no user", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedOut", umuState: "NotNeeded" }),
    );
    await mountWithSuspense();
    expect(mocks.useObject).toHaveBeenCalledWith("");
  });
});
