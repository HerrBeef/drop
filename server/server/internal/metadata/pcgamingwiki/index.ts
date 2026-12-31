import type { CompanyModel } from "~/prisma/client/models";
import { MetadataSource } from "~/prisma/client/enums";
import type { MetadataProvider } from "..";
import type {
  GameMetadataSearchResult,
  _FetchGameMetadataParams,
  GameMetadata,
  _FetchCompanyMetadataParams,
  CompanyMetadata,
} from "../types";
import * as jdenticon from "jdenticon";
import { DateTime } from "luxon";
import type { TaskRunContext } from "../../tasks";
import { PCGamingWikiClient } from "./client";
import {
  compileTags,
  parseTS,
  parseWebsitesGetFirst,
  parseWikiStringArray,
} from "./parser";
import type {
  PCGamingWikiCompany,
  PCGamingWikiGame,
  PCGamingWikiSearchStub,
} from "./types";

export class PCGamingWikiProvider implements MetadataProvider {
  private client: PCGamingWikiClient;

  constructor() {
    this.client = new PCGamingWikiClient(this.name());
  }

  name() {
    return "PCGamingWiki";
  }

  source() {
    return MetadataSource.PCGamingWiki;
  }

  async search(query: string) {
    const searchParams = new URLSearchParams({
      action: "cargoquery",
      tables: "Game",
      fields:
        "Game._pageID=PageID,Game._pageName=PageName,Game.Cover_URL,Game.Released",
      where: `Game._pageName="${query}"`,
      format: "json",
    });

    const response =
      await this.client.cargoQuery<PCGamingWikiSearchStub>(searchParams);

    const results: GameMetadataSearchResult[] = [];
    for (const result of response.cargoquery) {
      const game = result.title;
      const pageContent = await this.client.getPageContent(game.PageID);

      results.push({
        id: game.PageID,
        name: game.PageName,
        icon: game["Cover URL"] ?? "",
        description: pageContent.shortIntro,
        year:
          game.Released !== null && game.Released.length > 0
            ? parseTS(game.Released).year
            : 0,
      });
    }

    return results;
  }

  async fetchGame(
    { id, name, company, createObject }: _FetchGameMetadataParams,
    context?: TaskRunContext,
  ): Promise<GameMetadata> {
    context?.logger.info("Using PCGamingWiki provider");
    context?.progress(0);

    const searchParams = new URLSearchParams({
      action: "cargoquery",
      tables: "Game",
      fields:
        "Game._pageID=PageID,Game._pageName=PageName,Game.Cover_URL,Game.Developers,Game.Released,Game.Genres,Game.Publishers,Game.Themes,Game.Series,Game.Modes,Game.Perspectives,Game.Art_styles,Game.Pacing",
      where: `Game._pageID="${id}"`,
      format: "json",
    });

    const [res, pageContent] = await Promise.all([
      this.client.cargoQuery<PCGamingWikiGame>(searchParams),
      this.client.getPageContent(id),
    ]);
    if (res.cargoquery.length < 1)
      throw new Error("Error in pcgamingwiki, no game");

    const game = res.cargoquery[0].title;

    const publishers: CompanyModel[] = [];
    if (game.Publishers !== null) {
      context?.logger.info("Found publishers, importing...");
      const pubListClean = parseWikiStringArray(game.Publishers);
      for (const pub of pubListClean) {
        context?.logger.info(`Importing publisher "${pub}"...`);
        const res = await company(pub);
        if (res === undefined) {
          context?.logger.warn(`Failed to import publisher "${pub}"`);
          continue;
        }
        context?.logger.info(`Imported publisher "${pub}"`);
        publishers.push(res);
      }
    }

    context?.progress(40);

    const developers: CompanyModel[] = [];
    if (game.Developers !== null) {
      context?.logger.info("Found developers, importing...");
      const devListClean = parseWikiStringArray(game.Developers);
      for (const dev of devListClean) {
        context?.logger.info(`Importing developer "${dev}"...`);
        const res = await company(dev);
        if (res === undefined) {
          context?.logger.warn(`Failed to import developer "${dev}"`);
          continue;
        }
        context?.logger.info(`Imported developer "${dev}"`);
        developers.push(res);
      }
    }

    context?.progress(80);

    const icon = createObject(
      game["Cover URL"] !== null
        ? game["Cover URL"]
        : jdenticon.toPng(name, 512),
    );

    const released = game.Released
      ? DateTime.fromISO(game.Released.split(";")[0]!).toJSDate()
      : new Date();

    const metadata: GameMetadata = {
      id: game.PageID,
      name: game.PageName,
      edition: undefined,
      shortDescription: pageContent.shortIntro,
      description: pageContent.introduction,
      released,

      tags: compileTags(game),

      reviews: pageContent.reception,
      ageRatings: [],
      publishers,
      developers,

      icon: icon,
      bannerId: icon,
      coverId: icon,
      images: [icon],
    };

    context?.logger.info("PCGamingWiki provider finished.");
    context?.progress(100);

    return metadata;
  }

  async fetchCompany({
    query,
    createObject,
  }: _FetchCompanyMetadataParams): Promise<CompanyMetadata | undefined> {
    const searchParams = new URLSearchParams({
      action: "cargoquery",
      tables: "Company",
      fields:
        "Company.Parent,Company.Founded,Company.Defunct,Company.Website,Company._pageName=PageName,Company._pageID=PageID",
      where: `Company._pageName="Company:${query}"`,
      format: "json",
    });

    const res = await this.client.cargoQuery<PCGamingWikiCompany>(searchParams);

    for (let i = 0; i < res.cargoquery.length; i++) {
      const row = res.cargoquery[i];
      if (!row) continue;
      const company = row.title;

      const fixedCompanyName =
        parseWikiStringArray(company.PageName)[0] ?? company.PageName;
      const pageContent = await this.client.getPageContent(company.PageID);
      const icon = createObject(
        pageContent.coverImage || jdenticon.toPng(fixedCompanyName, 512),
      );

      const metadata: CompanyMetadata = {
        id: company.PageID,
        name: fixedCompanyName,
        shortDescription: "",
        description: "",
        website: parseWebsitesGetFirst(company?.Website),

        logo: icon,
        banner: icon,
      };
      return metadata;
    }

    return undefined;
  }
}
