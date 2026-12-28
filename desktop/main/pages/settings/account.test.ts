// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  useAppState: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.listen,
}));

vi.stubGlobal("useAppState", mocks.useAppState);

import SettingsAccountPage from "./account.vue";

describe("pages/settings/account", () => {
  beforeEach(() => {
    mocks.invoke.mockClear();
    mocks.listen.mockClear();
    mocks.listen.mockResolvedValue(vi.fn());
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
  });

  it("renders the General heading", () => {
    const wrapper = mount(SettingsAccountPage);
    expect(wrapper.text()).toContain("General");
  });

  it("renders the sign out section", () => {
    const wrapper = mount(SettingsAccountPage);
    expect(wrapper.text()).toContain("Sign out");
  });

  it("renders the sign out description", () => {
    const wrapper = mount(SettingsAccountPage);
    expect(wrapper.text()).toContain("Sign out of your Headwater account");
  });
});
