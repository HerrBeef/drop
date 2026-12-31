import { beforeEach, describe, expect, it, vi } from "vitest";
import { PCGamingWikiClient } from "./client";

vi.mock("../../cache", () => ({
  default: {
    createCache: () => ({ get: vi.fn(() => null), set: vi.fn() }),
  },
}));

vi.mock("../../config/sys-conf", () => ({
  systemConfig: { getHeadwaterVersion: () => "0.0.0-test" },
}));

vi.mock("..", () => ({
  MissingMetadataProviderConfig: class MissingMetadataProviderConfig extends Error {},
}));

const parseResponse = (coverSrc: string | undefined) => ({
  parse: {
    text: {
      "*": `
        <div class="introduction"><p>Intro</p></div>
        <table class="template-infobox">
          ${
            coverSrc === undefined
              ? ""
              : `<tr class="template-infobox-cover"><td><img src="${coverSrc}" /></td></tr>`
          }
        </table>
      `,
    },
  },
});

describe("PCGamingWikiClient.getPageContent", () => {
  let client: PCGamingWikiClient;

  beforeEach(() => {
    process.env.PCGAMINGWIKI_BOT_USERNAME = "bot";
    process.env.PCGAMINGWIKI_BOT_PASSWORD = "password";
    client = new PCGamingWikiClient("PCGamingWiki");
  });

  it("resolves relative cover image URLs against the wiki", async () => {
    vi.spyOn(client, "request").mockResolvedValue(
      parseResponse("/images/thumb/valve.png/512px-valve.png") as never,
    );

    const content = await client.getPageContent("9466");

    expect(content.coverImage).toBe(
      "https://www.pcgamingwiki.com/images/thumb/valve.png/512px-valve.png",
    );
  });

  it("resolves protocol-relative cover image URLs", async () => {
    vi.spyOn(client, "request").mockResolvedValue(
      parseResponse("//images.example/valve.png") as never,
    );

    const content = await client.getPageContent("9466");

    expect(content.coverImage).toBe("https://images.example/valve.png");
  });

  it("returns undefined when the infobox has no cover image", async () => {
    vi.spyOn(client, "request").mockResolvedValue(
      parseResponse(undefined) as never,
    );

    const content = await client.getPageContent("9466");

    expect(content.coverImage).toBeUndefined();
  });
});
