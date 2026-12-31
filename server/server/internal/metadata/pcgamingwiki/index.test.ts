import { beforeEach, describe, expect, it, vi } from "vitest";
import { PCGamingWikiProvider } from ".";

const mocks = vi.hoisted(() => ({
  cargoQuery: vi.fn(),
  getPageContent: vi.fn(),
}));

vi.mock("./client", () => ({
  PCGamingWikiClient: function () {
    return {
      cargoQuery: mocks.cargoQuery,
      getPageContent: mocks.getPageContent,
    };
  },
}));

const company = {
  PageID: "9466",
  PageName: "Company:Valve Corporation",
  Parent: null,
  Founded: null,
  Website: "https://www.valvesoftware.com",
  Founded__precision: null,
  Defunct__precision: null,
};

describe("PCGamingWikiProvider.fetchCompany", () => {
  const createObject = vi.fn(() => "object-1");
  let provider: PCGamingWikiProvider;

  beforeEach(() => {
    vi.clearAllMocks();
    provider = new PCGamingWikiProvider();
    mocks.cargoQuery.mockResolvedValue({
      cargoquery: [{ title: company }],
    });
    mocks.getPageContent.mockResolvedValue({
      shortIntro: "",
      introduction: "",
      reception: [],
      coverImage: "https://images.example/valve.png",
    });
  });

  it("uses the company infobox cover as the logo", async () => {
    const result = await provider.fetchCompany({
      query: "Valve Corporation",
      createObject,
    });

    expect(mocks.getPageContent).toHaveBeenCalledWith("9466");
    expect(createObject).toHaveBeenCalledWith(
      "https://images.example/valve.png",
    );
    expect(result).toMatchObject({
      id: "9466",
      name: "Valve Corporation",
      logo: "object-1",
      banner: "object-1",
      website: "https://www.valvesoftware.com",
    });
  });

  it("falls back to a generated icon when the company has no cover", async () => {
    mocks.getPageContent.mockResolvedValue({
      shortIntro: "",
      introduction: "",
      reception: [],
      coverImage: undefined,
    });

    await provider.fetchCompany({
      query: "Valve Corporation",
      createObject,
    });

    expect(createObject).toHaveBeenCalledWith(expect.any(Buffer));
  });

  it("returns undefined without fetching page content when no company matches", async () => {
    mocks.cargoQuery.mockResolvedValue({ cargoquery: [] });

    const result = await provider.fetchCompany({
      query: "Missing",
      createObject,
    });

    expect(result).toBeUndefined();
    expect(mocks.getPageContent).not.toHaveBeenCalled();
    expect(createObject).not.toHaveBeenCalled();
  });
});
