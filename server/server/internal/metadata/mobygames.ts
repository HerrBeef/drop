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

const MOBYGAMES_BASE_URL = "https://api.mobygames.com/v1";

interface MobyGamesGenre {
  genre_category: string;
  genre_category_id: number;
  genre_id: number;
  genre_name: string;
}

interface MobyGamesPlatform {
  first_release_date?: string;
  platform_id: number;
  platform_name: string;
}

interface MobyGamesCover {
  height: number;
  image: string;
  platforms: string[];
  thumbnail_image: string;
  width: number;
}

interface MobyGamesScreenshot {
  image: string;
  thumbnail_image: string;
  caption?: string;
}

interface MobyGamesGame {
  game_id: number;
  title: string;
  description?: string | null;
  moby_url: string;
  moby_score?: number;
  num_votes?: number;
  official_url?: string | null;
  genres?: MobyGamesGenre[];
  platforms?: MobyGamesPlatform[];
  sample_cover?: MobyGamesCover;
  sample_screenshots?: MobyGamesScreenshot[];
  alternate_titles?: { title: string; description?: string }[];
}

interface MobyGamesResponse {
  games?: MobyGamesGame[];
}

/**
 * MobyGames metadata provider.
 *
 * MobyGames is a large game database with broad coverage of older and niche
 * titles. Provides descriptions, cover art, screenshots, genres, release
 * dates, and critic scores.
 *
 * Note: The non-commercial API is rate-limited to 360 requests per hour.
 *
 * @see https://www.mobygames.com/info/api/
 */
export class MobyGamesProvider implements MetadataProvider {
  private apiKey: string;

  constructor() {
    const apiKey = process.env.MOBYGAMES_API_KEY;
    if (!apiKey) {
      throw new MissingMetadataProviderConfig("MOBYGAMES_API_KEY", this.name());
    }
    this.apiKey = apiKey;
  }

  name() {
    return "MobyGames";
  }

  source() {
    return MetadataSource.MobyGames;
  }

  private async request<T>(path: string): Promise<T | undefined> {
    const separator = path.includes("?") ? "&" : "?";
    const url = `${MOBYGAMES_BASE_URL}${path}${separator}api_key=${this.apiKey}`;
    try {
      const response = await $fetch<T>(url, {
        headers: {
          "User-Agent": HeadwaterUserAgent,
          Accept: "application/json",
        },
      });
      return response;
    } catch (e) {
      logger.warn(`MobyGames request error for ${path}: ${e}`);
      return undefined;
    }
  }

  /**
   * Convert MobyGames HTML description to plain text / simple markdown.
   * MobyGames descriptions use basic HTML (<p>, <em>, <a>, <strong>).
   */
  private htmlToMarkdown(html: string): string {
    if (!html || html.trim().length === 0) return "";

    let text = html;

    // Remove HTML comments
    text = text.replace(/<!--[\s\S]*?-->/g, "");

    // Convert bold/italic
    text = text.replace(
      /<(strong|b)[^>]*>([\s\S]*?)<\/(strong|b)>/gi,
      "**$2**",
    );
    text = text.replace(/<(em|i)[^>]*>([\s\S]*?)<\/(em|i)>/gi, "*$2*");

    // Convert links to markdown (keep text, drop URL for cleaner output)
    text = text.replace(/<a[^>]*>([\s\S]*?)<\/a>/gi, "$1");

    // Convert paragraphs to double newlines
    text = text.replace(/<\/p>\s*<p[^>]*>/gi, "\n\n");
    text = text.replace(/<p[^>]*>/gi, "");
    text = text.replace(/<\/p>/gi, "\n\n");

    // Convert line breaks
    text = text.replace(/<br\s*\/?>/gi, "\n");

    // Convert list items
    text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n");
    text = text.replace(/<\/?[uo]l[^>]*>/gi, "");

    // Strip remaining HTML tags
    text = text.replace(/<[^>]+>/g, "");

    // Decode common HTML entities
    text = text
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");

    // Clean up whitespace
    text = text
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n[ \t]+/g, "\n")
      .trim();

    return text;
  }

  private getEarliestReleaseDate(game: MobyGamesGame): Date | undefined {
    if (!game.platforms || game.platforms.length === 0) {
      return undefined;
    }

    let earliest: Date | undefined;
    for (const platform of game.platforms) {
      if (!platform.first_release_date) continue;
      const date = new Date(platform.first_release_date);
      if (isNaN(date.getTime())) continue;
      if (!earliest || date < earliest) {
        earliest = date;
      }
    }

    return earliest;
  }

  async search(query: string): Promise<GameMetadataSearchResult[]> {
    const encoded = encodeURIComponent(query);
    // Use format=normal to get cover thumbnails in a single request
    const response = await this.request<MobyGamesResponse>(
      `/games?title=${encoded}&format=normal&limit=10`,
    );

    if (!response?.games) return [];

    return response.games.map((game) => {
      const released = this.getEarliestReleaseDate(game);
      return {
        id: game.game_id.toString(),
        name: game.title,
        icon: game.sample_cover?.thumbnail_image ?? "",
        description: game.description
          ? this.htmlToMarkdown(game.description).substring(0, 200)
          : "",
        year: released?.getFullYear() ?? 0,
      };
    });
  }

  async fetchGame(
    { id, name, createObject }: _FetchGameMetadataParams,
    context?: TaskRunContext,
  ): Promise<GameMetadata> {
    context?.logger.info(`Fetching MobyGames metadata for game ID: ${id}`);
    context?.progress(0);

    const response = await this.request<MobyGamesResponse>(
      `/games?id=${id}&format=normal`,
    );

    const game = response?.games?.[0];
    if (!game) {
      context?.logger.error(`No game found on MobyGames with ID: ${id}`);
      throw new Error(`No game found on MobyGames with id: ${id}`);
    }

    context?.logger.info(`Found game: "${game.title}" on MobyGames`);
    context?.progress(20);

    // Cover image
    const coverUrl = game.sample_cover?.image;
    const thumbnailUrl = game.sample_cover?.thumbnail_image;

    const coverId = coverUrl
      ? createObject(coverUrl)
      : createObject(jdenticon.toPng(id, 512));

    const iconId = thumbnailUrl ? createObject(thumbnailUrl) : coverId;

    context?.progress(40);

    // Banner: use cover, or first screenshot if available
    const screenshots = game.sample_screenshots ?? [];
    const bannerId =
      screenshots.length > 0 ? createObject(screenshots[0].image) : coverId;

    // Images: cover + all screenshots
    const images: string[] = [coverId];
    for (const screenshot of screenshots) {
      images.push(createObject(screenshot.image));
    }

    context?.progress(60);

    // Genres as tags
    const tags = (game.genres ?? []).map((g) => g.genre_name);

    // MobyGames score as review
    const reviews: GameMetadataRating[] = [];
    if (game.moby_score !== undefined) {
      reviews.push({
        metadataId: game.game_id.toString(),
        metadataSource: MetadataSource.MobyGames,
        mReviewCount: game.num_votes ?? 0,
        mReviewRating: game.moby_score / 10, // MobyGames uses 0-10 scale
        mReviewHref: game.moby_url,
      });
    }

    context?.progress(80);

    // Description (HTML → markdown)
    const description = game.description
      ? this.htmlToMarkdown(game.description)
      : "";
    const shortDescription =
      description.length > 280
        ? description.substring(0, 280) + "..."
        : description;

    const released = this.getEarliestReleaseDate(game) ?? new Date(0);

    const metadata: GameMetadata = {
      id: game.game_id.toString(),
      name: game.title ?? name,
      shortDescription,
      description,
      released,
      publishers: [],
      developers: [],
      tags,
      reviews,
      ageRatings: [],
      icon: iconId,
      bannerId,
      coverId,
      images,
    };

    context?.logger.info("MobyGames provider finished.");
    context?.progress(100);

    return metadata;
  }

  async fetchCompany(
    _params: _FetchCompanyMetadataParams,
  ): Promise<CompanyMetadata | undefined> {
    // MobyGames API does not provide a company/developer search endpoint
    return undefined;
  }

  async fetchImages(params: _FetchImagesParams): Promise<ProviderImage[]> {
    const { id } = params;
    const images: ProviderImage[] = [];

    const response = await this.request<MobyGamesResponse>(
      `/games?id=${id}&format=normal`,
    );

    const game = response?.games?.[0];
    if (!game) return [];

    if (game.sample_cover) {
      images.push({
        url: game.sample_cover.image,
        thumbnailUrl: game.sample_cover.thumbnail_image,
        type: "cover",
        width: game.sample_cover.width,
        height: game.sample_cover.height,
        source: MetadataSource.MobyGames,
        sourceImageId: `${game.game_id}-cover`,
      });
    }

    for (const [index, screenshot] of (
      game.sample_screenshots ?? []
    ).entries()) {
      images.push({
        url: screenshot.image,
        thumbnailUrl: screenshot.thumbnail_image,
        type: "screenshot",
        source: MetadataSource.MobyGames,
        sourceImageId: `${game.game_id}-screenshot-${index}`,
      });
    }

    return images;
  }
}
