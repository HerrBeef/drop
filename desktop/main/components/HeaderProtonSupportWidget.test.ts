// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

const mocks = vi.hoisted(() => ({
  useAppState: vi.fn(),
  useProtonPaths: vi.fn(),
}));

vi.stubGlobal("useAppState", mocks.useAppState);
vi.stubGlobal("useProtonPaths", mocks.useProtonPaths);

import HeaderProtonSupportWidget from "./HeaderProtonSupportWidget.vue";

describe("HeaderProtonSupportWidget", () => {
  beforeEach(() => {
    mocks.useAppState.mockClear();
    mocks.useProtonPaths.mockClear();
  });

  const globalStubs = {
    NuxtLink: { template: "<a><slot /></a>", props: ["to"] },
    HeaderWidget: {
      template: "<div class=\"header-widget\"><slot /></div>",
      props: ["problem"],
    },
  };

  async function mountWithSuspense() {
    const wrapper = mount({
      components: { HeaderProtonSupportWidget },
      template: "<Suspense><HeaderProtonSupportWidget /></Suspense>",
    }, {
      global: { stubs: globalStubs },
    });
    await new Promise((r) => setTimeout(r, 20));
    return wrapper;
  }

  it("does not render link when umuState is NotNeeded", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedIn", umuState: "NotNeeded" }),
    );

    const wrapper = await mountWithSuspense();
    expect(wrapper.find("a").exists()).toBe(false);
  });

  it("does not call useProtonPaths when NotNeeded", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedIn", umuState: "NotNeeded" }),
    );

    await mountWithSuspense();
    expect(mocks.useProtonPaths).not.toHaveBeenCalled();
  });

  it("calls useProtonPaths when umuState is Installed", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedIn", umuState: "Installed" }),
    );
    mocks.useProtonPaths.mockResolvedValue({
      data: ref({ autodiscovered: [], custom: [], default: "/usr/bin/proton" }),
      refresh: vi.fn(),
    });

    await mountWithSuspense();
    expect(mocks.useProtonPaths).toHaveBeenCalled();
  });

  it("calls useProtonPaths when umuState is NotInstalled", async () => {
    mocks.useAppState.mockReturnValue(
      ref({ status: "SignedIn", umuState: "NotInstalled" }),
    );
    mocks.useProtonPaths.mockResolvedValue({
      data: ref({ autodiscovered: [], custom: [], default: "/usr/bin/proton" }),
      refresh: vi.fn(),
    });

    await mountWithSuspense();
    expect(mocks.useProtonPaths).toHaveBeenCalled();
  });
});
