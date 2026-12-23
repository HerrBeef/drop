import { MetadataSource } from "~/prisma/client/enums";
import type { MetadataProvider } from ".";
import { MissingMetadataProviderConfig, HeadwaterUserAgent } from ".";
import type {
  GameMetadataSearchResult,
  _FetchGameMetadataParams,
  GameMetadata,
  _FetchCompanyMetadataParams,
  CompanyMetadata,
  _FetchImagesParams,
  ProviderImage,
} from "./types";
import * as jdenticon from "jdenticon";
import type { TaskRunContext } from "../tasks";
import { logger } from "~/server/internal/logging";

const SGDB_BASE_URL = "https://www.steamgriddb.com/api/v2";

interface SGDBResponse {
  success: boolean;
  errors?: string[];
}

interface SGDBSearchResult {
  id: number;
  name: string;
  types: string[];
  verified: boolean;
}

interface SGDBSearchResponse extends SGDBResponse {
  data: SGDBSearchResult[];
}

interface SGDBGrid {
  id: number;
  score: number;
  style: string;
  width: number;
  height: number;
  nsfw: boolean;
  humor: boolean;
  mime: string;
  language: string;
  url: string;
  thumb: string;
  lock: boolean;
  epilepsy: boolean;
  upvotes: number;
  downvotes: number;
  author: {
    name: string;
    steam64: string;
    avatar: string;
  };
}

interface SGDBGridResponse extends SGDBResponse {
  data: SGDBGrid[];
}

interface SGDBImage {
  id: number;
  score: number;
  style: string;
  url: string;
  thumb: string;
  tags: string[];
  author: {
    name: string;
    steam64: string;
    avatar: string;
  };
}

interface SGDBImageResponse extends SGDBResponse {
  data: SGDBImage[];
}

/**
 * SteamGridDB metadata provider.
 *
 * SteamGridDB is an artwork-focused provider — it supplies community-created
 * grids (covers), heroes (banners), logos, and icons for games. It does not
 * provide textual metadata like descriptions, release dates, or company info.
 *
 * @see https://www.steamgriddb.com/api/v2
 */
export class SteamGridDBProvider implements MetadataProvider {
  private apiKey: string;

  constructor() {
    const apiKey = process.env.STEAMGRIDDB_API_KEY;
    if (!apiKey) {
      throw new MissingMetadataProviderConfig(
        "STEAMGRIDDB_API_KEY",
        this.name(),
      );
    }
    this.apiKey = apiKey;
  }

  name() {
    return "SteamGridDB";
  }

  source() {
    return MetadataSource.SteamGridDB;
  }

  private async request<T extends SGDBResponse>(
    path: string,
  ): Promise<T | undefined> {
    const url = `${SGDB_BASE_URL}${path}`;
    try {
      const response = await $fetch<T>(url, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "User-Agent": HeadwaterUserAgent,
          Accept: "application/json",
        },
      });
      if (!response.success) {
        logger.warn(
          `SteamGridDB request failed for ${path}: ${response.errors?.join(", ")}`,
        );
        return undefined;
      }
      return response;
    } catch (e) {
      logger.warn(`SteamGridDB request error for ${path}: ${e}`);
      return undefined;
    }
  }

  async search(query: string): Promise<GameMetadataSearchResult[]> {
    const encoded = encodeURIComponent(query);
    const response = await this.request<SGDBSearchResponse>(
      `/search/autocomplete/${encoded}`,
    );
    if (!response?.data) return [];

    return response.data.map((game) => ({
      id: game.id.toString(),
      name: game.name,
      icon: "",
      description: "",
      year: 0,
    }));
  }

  /**
   * Pick the best grid for use as a cover image.
   * Prefers vertical (poster-style) grids, then highest score.
   */
  private pickCoverGrid(grids: SGDBGrid[]): SGDBGrid | undefined {
    const vertical = grids.filter((g) => g.height > g.width && !g.nsfw);
    const candidates =
      vertical.length > 0 ? vertical : grids.filter((g) => !g.nsfw);
    if (candidates.length === 0) return undefined;
    return candidates.reduce((best, g) => (g.score > best.score ? g : best));
  }

  /**
   * Pick the best hero image for use as a banner.
   * Prefers highest score, excludes NSFW.
   */
  private pickBestImage(images: SGDBImage[]): SGDBImage | undefined {
    const candidates = images.filter((i) => !i.tags?.includes("nsfw"));
    if (candidates.length === 0) return undefined;
    return candidates.reduce((best, i) => (i.score > best.score ? i : best));
  }

  async fetchGame(
    { id, name, createObject }: _FetchGameMetadataParams,
    context?: TaskRunContext,
  ): Promise<GameMetadata> {
    context?.logger.info(`Fetching SteamGridDB artwork for game ID: ${id}`);
    context?.progress(0);

    const [gridsResponse, heroesResponse, logosResponse, iconsResponse] =
      await Promise.all([
        this.request<SGDBGridResponse>(`/grids/game/${id}`),
        this.request<SGDBImageResponse>(`/heroes/game/${id}`),
        this.request<SGDBImageResponse>(`/logos/game/${id}`),
        this.request<SGDBImageResponse>(`/icons/game/${id}`),
      ]);

    context?.progress(30);

    const grids = gridsResponse?.data ?? [];
    const heroes = heroesResponse?.data ?? [];
    const logos = logosResponse?.data ?? [];
    const icons = iconsResponse?.data ?? [];

    // Cover: best vertical grid, fallback to any grid, fallback to jdenticon
    const coverGrid = this.pickCoverGrid(grids);
    const coverId = coverGrid
      ? createObject(coverGrid.url)
      : createObject(jdenticon.toPng(id, 512));

    // Banner: best hero, fallback to best horizontal grid, fallback to cover
    const bestHero = this.pickBestImage(heroes);
    const horizontalGrid = grids.find((g) => g.width > g.height && !g.nsfw);
    const bannerId = bestHero
      ? createObject(bestHero.url)
      : horizontalGrid
        ? createObject(horizontalGrid.url)
        : coverId;

    // Icon: best icon, fallback to cover
    const bestIcon = this.pickBestImage(icons);
    const iconId = bestIcon ? createObject(bestIcon.url) : coverId;

    context?.progress(60);

    // Images: all SFW grids, heroes, and logos
    const images: string[] = [coverId];
    for (const grid of grids) {
      if (grid.nsfw) continue;
      if (grid.id === coverGrid?.id) continue;
      images.push(createObject(grid.url));
    }
    for (const hero of heroes) {
      if (hero.tags?.includes("nsfw")) continue;
      if (hero.id === bestHero?.id) continue;
      images.push(createObject(hero.url));
    }
    for (const logo of logos) {
      if (logo.tags?.includes("nsfw")) continue;
      images.push(createObject(logo.url));
    }

    context?.progress(90);

    const metadata: GameMetadata = {
      id,
      name,
      shortDescription: "",
      description: "",
      released: new Date(0),
      publishers: [],
      developers: [],
      tags: [],
      reviews: [],
      ageRatings: [],
      icon: iconId,
      bannerId,
      coverId,
      images,
    };

    context?.logger.info("SteamGridDB provider finished.");
    context?.progress(100);

    return metadata;
  }

  async fetchCompany(
    _params: _FetchCompanyMetadataParams,
  ): Promise<CompanyMetadata | undefined> {
    // SteamGridDB does not provide company/publisher data
    return undefined;
  }

  async fetchImages(params: _FetchImagesParams): Promise<ProviderImage[]> {
    const { id } = params;
    const images: ProviderImage[] = [];

    const [gridsResponse, heroesResponse, logosResponse, iconsResponse] =
      await Promise.all([
        this.request<SGDBGridResponse>(`/grids/game/${id}`),
        this.request<SGDBImageResponse>(`/heroes/game/${id}`),
        this.request<SGDBImageResponse>(`/logos/game/${id}`),
        this.request<SGDBImageResponse>(`/icons/game/${id}`),
      ]);

    const grids = gridsResponse?.data ?? [];
    const heroes = heroesResponse?.data ?? [];
    const logos = logosResponse?.data ?? [];
    const icons = iconsResponse?.data ?? [];

    for (const grid of grids) {
      if (grid.nsfw) continue;
      const isVertical = grid.height > grid.width;
      images.push({
        url: grid.url,
        thumbnailUrl: grid.thumb,
        type: isVertical ? "cover" : "banner",
        width: grid.width,
        height: grid.height,
        source: MetadataSource.SteamGridDB,
        sourceImageId: grid.id.toString(),
      });
    }

    for (const hero of heroes) {
      if (hero.tags?.includes("nsfw")) continue;
      images.push({
        url: hero.url,
        thumbnailUrl: hero.thumb,
        type: "banner",
        source: MetadataSource.SteamGridDB,
        sourceImageId: hero.id.toString(),
      });
    }

    for (const logo of logos) {
      if (logo.tags?.includes("nsfw")) continue;
      images.push({
        url: logo.url,
        thumbnailUrl: logo.thumb,
        type: "logo",
        source: MetadataSource.SteamGridDB,
        sourceImageId: logo.id.toString(),
      });
    }

    for (const icon of icons) {
      if (icon.tags?.includes("nsfw")) continue;
      images.push({
        url: icon.url,
        thumbnailUrl: icon.thumb,
        type: "icon",
        source: MetadataSource.SteamGridDB,
        sourceImageId: icon.id.toString(),
      });
    }

    return images;
  }
}
