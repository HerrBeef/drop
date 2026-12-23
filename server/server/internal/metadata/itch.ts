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
import type { CompanyModel } from "~/prisma/client/models";

const ITCH_BASE_URL = "https://api.itch.io";

interface ItchUser {
  id: number;
  username: string;
  display_name?: string;
  displayName?: string;
  url: string;
  cover_url?: string;
  coverUrl?: string;
  still_cover_url?: string;
  stillCoverUrl?: string;
  developer?: boolean;
}

interface ItchGame {
  id: number;
  title: string;
  url: string;
  short_text?: string;
  shortText?: string;
  cover_url?: string;
  coverUrl?: string;
  still_cover_url?: string;
  stillCoverUrl?: string;
  created_at?: string;
  createdAt?: string;
  published_at?: string;
  publishedAt?: string;
  classification?: string;
  type?: string;
  min_price?: number;
  minPrice?: number;
  can_be_bought?: boolean;
  canBeBought?: boolean;
  platforms?: {
    windows?: string;
    linux?: string;
    osx?: string;
  };
  user?: ItchUser;
  user_id?: number;
  userId?: number;
}

interface ItchSearchGamesResponse {
  page?: number;
  per_page?: number;
  perPage?: number;
  games?: ItchGame[];
  errors?: string[];
}

interface ItchGetGameResponse {
  game?: ItchGame;
  errors?: string[];
}

interface ItchSearchUsersResponse {
  page?: number;
  per_page?: number;
  perPage?: number;
  users?: ItchUser[];
  errors?: string[];
}

/**
 * itch.io metadata provider.
 *
 * Provides game metadata from itch.io — titles, descriptions, cover art,
 * release dates, and creator/developer information.
 *
 * Requires an itch.io API key generated from user settings.
 *
 * @see https://itch.io/docs/api/serverside
 */
export class ItchIoProvider implements MetadataProvider {
  private apiKey: string;

  constructor() {
    const apiKey = process.env.ITCHIO_API_KEY;
    if (!apiKey) {
      throw new MissingMetadataProviderConfig("ITCHIO_API_KEY", this.name());
    }
    this.apiKey = apiKey;
  }

  name() {
    return "itch.io";
  }

  source() {
    return MetadataSource.ItchIo;
  }

  private async request<T>(path: string): Promise<T | undefined> {
    const url = `${ITCH_BASE_URL}${path}`;
    try {
      const response = await $fetch<T>(url, {
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "User-Agent": HeadwaterUserAgent,
          Accept: "application/json",
        },
      });
      return response;
    } catch (e) {
      logger.warn(`itch.io request error for ${path}: ${e}`);
      return undefined;
    }
  }

  private getDisplayName(user: ItchUser): string {
    return user.display_name ?? user.displayName ?? user.username;
  }

  private getCoverUrl(game: ItchGame): string {
    // Prefer still_cover_url (non-GIF) over cover_url (may be GIF)
    return (
      game.still_cover_url ??
      game.stillCoverUrl ??
      game.cover_url ??
      game.coverUrl ??
      ""
    );
  }

  private getPublishedDate(game: ItchGame): Date {
    const published =
      game.published_at ??
      game.publishedAt ??
      game.created_at ??
      game.createdAt;
    if (published) {
      const date = new Date(published);
      if (!isNaN(date.getTime())) return date;
    }
    return new Date(0);
  }

  async search(query: string): Promise<GameMetadataSearchResult[]> {
    const encoded = encodeURIComponent(query);
    const response = await this.request<ItchSearchGamesResponse>(
      `/search/games?query=${encoded}`,
    );

    if (!response?.games || response.errors) {
      if (response?.errors) {
        logger.warn(`itch.io search errors: ${response.errors.join(", ")}`);
      }
      return [];
    }

    // Only include actual games, not tools/assets/comics/etc.
    return response.games
      .filter((game) => {
        const classification = game.classification;
        return !classification || classification === "game";
      })
      .map((game) => {
        const published = this.getPublishedDate(game);
        return {
          id: game.id.toString(),
          name: game.title,
          icon: this.getCoverUrl(game),
          description: game.short_text ?? game.shortText ?? "",
          year: published.getFullYear() || 0,
        };
      });
  }

  async fetchGame(
    { id, name, company, createObject }: _FetchGameMetadataParams,
    context?: TaskRunContext,
  ): Promise<GameMetadata> {
    context?.logger.info(`Fetching itch.io metadata for game ID: ${id}`);
    context?.progress(0);

    const response = await this.request<ItchGetGameResponse>(`/games/${id}`);

    if (!response?.game || response.errors) {
      context?.logger.error(`No game found on itch.io with ID: ${id}`);
      throw new Error(`No game found on itch.io with id: ${id}`);
    }

    const game = response.game;
    context?.logger.info(`Found game: "${game.title}" on itch.io`);
    context?.progress(20);

    // Cover image
    const coverUrl = this.getCoverUrl(game);
    const coverId = coverUrl
      ? createObject(coverUrl)
      : createObject(jdenticon.toPng(id, 512));

    // Use cover as icon and banner too (itch.io only provides one image)
    const iconId = coverId;
    const bannerId = coverId;
    const images = [coverId];

    context?.progress(40);

    // Creator as developer/publisher
    const publishers: CompanyModel[] = [];
    const developers: CompanyModel[] = [];

    if (game.user) {
      const creatorName = this.getDisplayName(game.user);
      context?.logger.info(`Found creator: "${creatorName}"`);

      const comp = await company(creatorName);
      if (comp) {
        // On itch.io, the creator is typically both developer and publisher
        developers.push(comp);
        publishers.push(comp);
        context?.logger.info(
          `Imported creator "${creatorName}" as developer and publisher`,
        );
      } else {
        context?.logger.warn(`Failed to fetch creator: "${creatorName}"`);
      }
    }

    context?.progress(80);

    const shortText = game.short_text ?? game.shortText ?? "";
    const released = this.getPublishedDate(game);

    const metadata: GameMetadata = {
      id: game.id.toString(),
      name: game.title ?? name,
      shortDescription: shortText,
      description: shortText,
      released,
      publishers,
      developers,
      tags: [],
      reviews: [],
      ageRatings: [],
      icon: iconId,
      bannerId,
      coverId,
      images,
    };

    context?.logger.info("itch.io provider finished.");
    context?.progress(100);

    return metadata;
  }

  async fetchCompany({
    query,
    createObject,
  }: _FetchCompanyMetadataParams): Promise<CompanyMetadata | undefined> {
    const encoded = encodeURIComponent(query);
    const response = await this.request<ItchSearchUsersResponse>(
      `/search/users?query=${encoded}`,
    );

    if (!response?.users || response.users.length === 0 || response.errors) {
      return undefined;
    }

    // Find the best match — prefer exact username/display name matches
    const lowerQuery = query.toLowerCase();
    const user =
      response.users.find((u) => u.username.toLowerCase() === lowerQuery) ??
      response.users.find(
        (u) => this.getDisplayName(u).toLowerCase() === lowerQuery,
      ) ??
      response.users[0];

    const displayName = this.getDisplayName(user);
    const logoUrl =
      user.still_cover_url ??
      user.stillCoverUrl ??
      user.cover_url ??
      user.coverUrl;

    const logo = logoUrl
      ? createObject(logoUrl)
      : createObject(jdenticon.toPng(displayName, 512));

    return {
      id: user.id.toString(),
      name: displayName,
      shortDescription: "",
      description: "",
      website: user.url,
      logo,
      banner: logo,
    };
  }

  async fetchImages(params: _FetchImagesParams): Promise<ProviderImage[]> {
    const { id } = params;
    const images: ProviderImage[] = [];

    const response = await this.request<ItchGetGameResponse>(`/games/${id}`);
    const game = response?.game;
    if (!game) return [];

    const coverUrl = this.getCoverUrl(game);
    if (coverUrl) {
      images.push({
        url: coverUrl,
        type: "cover",
        source: MetadataSource.ItchIo,
        sourceImageId: `${game.id}-cover`,
      });
    }

    return images;
  }
}
