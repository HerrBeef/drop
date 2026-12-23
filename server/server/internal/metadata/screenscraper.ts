import { MetadataSource } from "~/prisma/client/enums";
import type { MetadataProvider } from ".";
import { MissingMetadataProviderConfig, HeadwaterUserAgent } from ".";
import type {
  GameMetadataSearchResult,
  _FetchGameMetadataParams,
  GameMetadata,
  _FetchCompanyMetadataParams,
  CompanyMetadata,
  GameMetadataRating,
  _FetchImagesParams,
  ProviderImage,
} from "./types";
import * as jdenticon from "jdenticon";
import type { TaskRunContext } from "../tasks";
import { logger } from "~/server/internal/logging";
import type { CompanyModel } from "~/prisma/client/models";

const SCREENSCRAPER_BASE_URL = "https://api.screenscraper.fr/api2";

interface SSLangText {
  langue: string;
  text: string;
}

interface SSName {
  langue: string;
  text: string;
  region?: string;
}

interface SSMedia {
  type: string;
  parent?: string;
  url: string;
  format?: string;
  region?: string;
  langue?: string;
}

interface SSGenre {
  id: string;
  noms: SSLangText[];
}

interface SSClassification {
  type: string;
  text: string;
}

interface SSGame {
  id: string;
  romid?: string;
  noms: SSName[];
  systemeid?: string;
  systeme?: { id: string; noms: SSLangText[] };
  editeur?: { id: string; text: string };
  developpeur?: { id: string; text: string };
  joueurs?: string;
  note?: { text: string };
  genres?: SSGenre[];
  synopsis?: SSLangText[];
  dates?: SSName[];
  medias?: SSMedia[];
  classifications?: SSClassification[];
}

interface SSHeader {
  APIversion: string;
  commandRequested: string;
  success: string;
  error: string;
}

interface SSSearchResponse {
  header: SSHeader;
  response?: {
    jeux?: {
      jeu: SSGame | SSGame[];
    };
  };
}

interface SSGameInfoResponse {
  header: SSHeader;
  response?: {
    jeu?: SSGame;
  };
}

/**
 * ScreenScraper metadata provider.
 *
 * ScreenScraper is a community-driven database focused on retro gaming,
 * with extensive coverage of older systems and niche titles. Provides
 * game metadata, artwork (covers, screenshots, banners), ratings, and
 * platform data.
 *
 * Requires developer credentials (dev ID + dev password). User credentials
 * are optional but increase rate limits.
 *
 * @see https://www.screenscraper.fr/webapi2.php
 */
export class ScreenScraperProvider implements MetadataProvider {
  private devId: string;
  private devPassword: string;
  private softName: string;
  private userId?: string;
  private userPassword?: string;

  constructor() {
    const devId = process.env.SCREENSCRAPER_DEV_ID;
    if (!devId) {
      throw new MissingMetadataProviderConfig(
        "SCREENSCRAPER_DEV_ID",
        this.name(),
      );
    }
    const devPassword = process.env.SCREENSCRAPER_DEV_PASSWORD;
    if (!devPassword) {
      throw new MissingMetadataProviderConfig(
        "SCREENSCRAPER_DEV_PASSWORD",
        this.name(),
      );
    }
    const softName = process.env.SCREENSCRAPER_SOFTNAME ?? "Headwater";

    this.devId = devId;
    this.devPassword = devPassword;
    this.softName = softName;
    this.userId = process.env.SCREENSCRAPER_USER_ID;
    this.userPassword = process.env.SCREENSCRAPER_USER_PASSWORD;
  }

  name() {
    return "ScreenScraper";
  }

  source() {
    return MetadataSource.ScreenScraper;
  }

  private buildAuthParams(): URLSearchParams {
    const params = new URLSearchParams({
      devid: this.devId,
      devpassword: this.devPassword,
      softname: this.softName,
      output: "json",
    });
    if (this.userId && this.userPassword) {
      params.set("ssid", this.userId);
      params.set("sspassword", this.userPassword);
    }
    return params;
  }

  private async request<T>(
    endpoint: string,
    params: URLSearchParams,
  ): Promise<T | undefined> {
    const authParams = this.buildAuthParams();
    for (const [key, value] of params.entries()) {
      authParams.set(key, value);
    }
    const url = `${SCREENSCRAPER_BASE_URL}/${endpoint}?${authParams.toString()}`;
    try {
      const response = await $fetch<T>(url, {
        headers: {
          "User-Agent": HeadwaterUserAgent,
          Accept: "application/json",
        },
      });
      return response;
    } catch (e) {
      logger.warn(`ScreenScraper request error for ${endpoint}: ${e}`);
      return undefined;
    }
  }

  /**
   * Pick the best localized text from a list, preferring English then French.
   */
  private pickLocalized(texts: SSLangText[] | undefined): string {
    if (!texts || texts.length === 0) return "";
    const en = texts.find((t) => t.langue === "en");
    if (en) return en.text;
    const fr = texts.find((t) => t.langue === "fr");
    if (fr) return fr.text;
    return texts[0].text;
  }

  /**
   * Pick the best name from a list, preferring worldwide/English releases.
   */
  private pickName(names: SSName[] | undefined): string {
    if (!names || names.length === 0) return "";
    // Prefer worldwide English name
    const worstEnglish = names.find(
      (n) => n.langue === "en" && (!n.region || n.region === "wor"),
    );
    if (worstEnglish) return worstEnglish.text;
    const en = names.find((n) => n.langue === "en");
    if (en) return en.text;
    const wor = names.find((n) => !n.region || n.region === "wor");
    if (wor) return wor.text;
    return names[0].text;
  }

  /**
   * Find media URL by type. ScreenScraper media types include:
   * - box-2D: 2D box art (cover)
   * - box-3D: 3D box art
   * - ss: screenshot
   * - wheel: logo/wheel art
   * - marquee: marquee/banner
   * - video: video
   */
  private findMedia(
    medias: SSMedia[] | undefined,
    types: string[],
  ): string | undefined {
    if (!medias) return undefined;
    for (const type of types) {
      const media = medias.find((m) => m.type === type);
      if (media?.url) return media.url;
    }
    return undefined;
  }

  private getReleaseDate(game: SSGame): Date | undefined {
    if (!game.dates || game.dates.length === 0) return undefined;
    // Prefer worldwide release date
    const wor = game.dates.find((d) => !d.region || d.region === "wor");
    const dateStr = wor?.text ?? game.dates[0]?.text;
    if (!dateStr) return undefined;
    // ScreenScraper dates can be "YYYY", "YYYY-MM", or "YYYY-MM-DD"
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) {
      // Try parsing just the year
      const year = parseInt(dateStr.substring(0, 4), 10);
      if (!isNaN(year) && year > 1950 && year < 2100) {
        return new Date(year, 0, 1);
      }
      return undefined;
    }
    return date;
  }

  async search(query: string): Promise<GameMetadataSearchResult[]> {
    const params = new URLSearchParams({
      recherche: query,
    });

    const response = await this.request<SSSearchResponse>(
      "jeuRecherche.php",
      params,
    );

    if (!response?.header || response.header.success !== "true") {
      if (response?.header?.error) {
        logger.warn(`ScreenScraper search error: ${response.header.error}`);
      }
      return [];
    }

    const jeux = response.response?.jeux?.jeu;
    if (!jeux) return [];

    const games = Array.isArray(jeux) ? jeux : [jeux];

    return games.map((game) => {
      const released = this.getReleaseDate(game);
      const coverUrl = this.findMedia(game.medias, ["box-2D", "box-3D"]);
      return {
        id: game.id,
        name: this.pickName(game.noms),
        icon: coverUrl ?? "",
        description: this.pickLocalized(game.synopsis).substring(0, 200),
        year: released?.getFullYear() ?? 0,
      };
    });
  }

  async fetchGame(
    { id, name, company, createObject }: _FetchGameMetadataParams,
    context?: TaskRunContext,
  ): Promise<GameMetadata> {
    context?.logger.info(`Fetching ScreenScraper metadata for game ID: ${id}`);
    context?.progress(0);

    const params = new URLSearchParams({
      jeuid: id,
    });

    const response = await this.request<SSGameInfoResponse>(
      "jeuInfos.php",
      params,
    );

    if (!response?.header || response.header.success !== "true") {
      context?.logger.error(
        `ScreenScraper error: ${response?.header?.error ?? "Unknown error"}`,
      );
      throw new Error(`No game found on ScreenScraper with id: ${id}`);
    }

    const game = response.response?.jeu;
    if (!game) {
      context?.logger.error(`No game found on ScreenScraper with ID: ${id}`);
      throw new Error(`No game found on ScreenScraper with id: ${id}`);
    }

    const gameName = this.pickName(game.noms) || name;
    context?.logger.info(`Found game: "${gameName}" on ScreenScraper`);
    context?.progress(20);

    // Cover: prefer 2D box art, fallback to 3D
    const coverUrl = this.findMedia(game.medias, ["box-2D", "box-3D"]);
    const coverId = coverUrl
      ? createObject(coverUrl)
      : createObject(jdenticon.toPng(id, 512));

    // Icon: prefer wheel/logo art, fallback to cover
    const iconUrl = this.findMedia(game.medias, ["wheel", "box-2D"]);
    const iconId = iconUrl ? createObject(iconUrl) : coverId;

    // Banner: prefer marquee or screenshot, fallback to cover
    const bannerUrl = this.findMedia(game.medias, ["marquee", "ss"]);
    const bannerId = bannerUrl ? createObject(bannerUrl) : coverId;

    context?.progress(40);

    // Images: cover + all screenshots
    const images: string[] = [coverId];
    if (game.medias) {
      for (const media of game.medias) {
        if (media.type === "ss" && media.url) {
          images.push(createObject(media.url));
        }
      }
    }

    context?.progress(60);

    // Developer and publisher
    const developers: CompanyModel[] = [];
    const publishers: CompanyModel[] = [];

    if (game.developpeur?.text) {
      const dev = await company(game.developpeur.text);
      if (dev) {
        developers.push(dev);
        context?.logger.info(`Imported developer: "${game.developpeur.text}"`);
      }
    }

    if (game.editeur?.text) {
      const pub = await company(game.editeur.text);
      if (pub) {
        publishers.push(pub);
        context?.logger.info(`Imported publisher: "${game.editeur.text}"`);
      }
    }

    context?.progress(80);

    // Genres as tags (prefer English names)
    const tags = (game.genres ?? [])
      .map((g) => this.pickLocalized(g.noms))
      .filter(Boolean);

    // Rating as review
    const reviews: GameMetadataRating[] = [];
    if (game.note?.text) {
      const score = parseFloat(game.note.text);
      if (!isNaN(score)) {
        reviews.push({
          metadataId: game.id,
          metadataSource: MetadataSource.ScreenScraper,
          mReviewCount: 0,
          mReviewRating: score / 20, // ScreenScraper uses 0-20 scale
          mReviewHref: `https://www.screenscraper.fr/jeu/${game.id}`,
        });
      }
    }

    // Description from synopsis
    const description = this.pickLocalized(game.synopsis);
    const shortDescription =
      description.length > 280
        ? description.substring(0, 280) + "..."
        : description;

    const released = this.getReleaseDate(game) ?? new Date(0);

    const metadata: GameMetadata = {
      id: game.id,
      name: gameName,
      shortDescription,
      description,
      released,
      publishers,
      developers,
      tags,
      reviews,
      ageRatings: [],
      icon: iconId,
      bannerId,
      coverId,
      images,
    };

    context?.logger.info("ScreenScraper provider finished.");
    context?.progress(100);

    return metadata;
  }

  async fetchCompany(
    _params: _FetchCompanyMetadataParams,
  ): Promise<CompanyMetadata | undefined> {
    // ScreenScraper API does not provide a company/developer search endpoint.
    // Developer and publisher info is embedded in game responses.
    return undefined;
  }

  async fetchImages(params: _FetchImagesParams): Promise<ProviderImage[]> {
    const { id } = params;
    const images: ProviderImage[] = [];

    const requestParams = new URLSearchParams({ jeuid: id });
    const response = await this.request<SSGameInfoResponse>(
      "jeuInfos.php",
      requestParams,
    );

    if (!response?.header || response.header.success !== "true") return [];

    const game = response.response?.jeu;
    if (!game?.medias) return [];

    const mediaTypeMap: Record<string, ProviderImage["type"]> = {
      "box-2D": "cover",
      "box-3D": "cover",
      ss: "screenshot",
      wheel: "logo",
      marquee: "banner",
      "support-2D": "other",
      video: "other",
    };

    for (const [index, media] of game.medias.entries()) {
      if (!media.url) continue;
      const type = mediaTypeMap[media.type] ?? "other";
      images.push({
        url: media.url,
        type,
        source: MetadataSource.ScreenScraper,
        sourceImageId: `${game.id}-${media.type}-${index}`,
      });
    }

    return images;
  }
}
