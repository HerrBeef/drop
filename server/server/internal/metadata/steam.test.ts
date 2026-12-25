import { beforeEach, describe, expect, it, vi } from "vitest";
import { AgeRatingOrganization } from "~/prisma/client/enums";

import { SteamProvider } from "./steam";

vi.mock(".", () => ({
  HeadwaterUserAgent: "Headwater/test",
}));

vi.mock("jdenticon", () => ({
  toPng: vi.fn(() => Buffer.from("image")),
}));

const mockFetch = vi.fn();
vi.stubGlobal("$fetch", mockFetch);

describe("SteamProvider age ratings", () => {
  const provider = new SteamProvider();

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("returns no ratings when the response has none", () => {
    expect(provider["_extractAgeRatings"](undefined)).toEqual([]);
  });

  it("skips entries without a usable rating", () => {
    const ratings = {
      esrb: { descriptors: "Fantasy Violence" },
      usk: { rating: " " },
      pegi: { rating: "16" },
    };

    expect(provider["_extractAgeRatings"](ratings)).toEqual([
      { organization: AgeRatingOrganization.PEGI, rating: "16" },
    ]);
  });

  it("uppercases unknown non-empty ratings", () => {
    expect(provider["_extractAgeRatings"]({ esrb: { rating: "rp" } })).toEqual([
      { organization: AgeRatingOrganization.ESRB, rating: "RP" },
    ]);
  });

  it("normalizes known ratings and ignores unsupported organizations", () => {
    expect(
      provider["_extractAgeRatings"]({
        esrb: { rating: "m" },
        unknown: { rating: "18" },
      }),
    ).toEqual([{ organization: AgeRatingOrganization.ESRB, rating: "M" }]);
  });

  it("completes a game import when a rating entry is incomplete", async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes("IStoreBrowseService/GetItems")) {
        return {
          response: {
            store_items: [
              {
                appid: "655",
                success: 1,
                name: "The Binding of Isaac: Rebirth",
                basic_info: { short_description: "A roguelike" },
                release: { steam_release_date: 0 },
                tagids: [],
                reviews: {
                  summary_filtered: {
                    review_count: 100,
                    percent_positive: 90,
                  },
                },
                assets: {},
                screenshots: {
                  all_ages_screenshots: [],
                  mature_content_screenshots: [],
                },
                full_description: "",
              },
            ],
          },
        };
      }
      if (url.includes("store.steampowered.com/app/655")) {
        return "<html><body></body></html>";
      }
      if (url.includes("store.steampowered.com/api/appdetails")) {
        return {
          "655": {
            success: true,
            data: {
              detailed_description: "",
              about_the_game: "",
              ratings: {
                esrb: { descriptors: "Fantasy Violence" },
                pegi: { rating: "16" },
              },
            },
          },
        };
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    const result = await provider.fetchGame({
      id: "655",
      name: "The Binding of Isaac: Rebirth",
      company: vi.fn(),
      createObject: vi.fn(() => "object-id"),
    });

    expect(result.name).toBe("The Binding of Isaac: Rebirth");
    expect(result.ageRatings).toEqual([
      { organization: AgeRatingOrganization.PEGI, rating: "16" },
    ]);
  });
});
