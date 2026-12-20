import type { Cheerio, CheerioAPI } from "cheerio";
import type { Element } from "domhandler";
import { MetadataSource } from "~/prisma/client/enums";
import { type } from "arktype";
import type { GameMetadataRating } from "../types";
import { logger } from "~/server/internal/logging";
import { ratingProviderReview } from "./types";
import type { PCGamingWikiGame, StringArrayKeys } from "./types";
import { DateTime } from "luxon";

/**
 * Parses a review ID from a URL href.
 * Supports Metacritic, OpenCritic, and IGDB URL formats.
 */
function parseIdFromHref(href: string): string | undefined {
  const url = new URL(href);
  const opencriticRegex = /^\/game\/(\d+)\/.+$/;

  switch (url.hostname.toLocaleLowerCase()) {
    case "www.metacritic.com": {
      // https://www.metacritic.com/game/elden-ring/critic-reviews/?platform=pc
      return url.pathname
        .replace("/game/", "")
        .replace("/critic-reviews", "")
        .replace(/\/$/, "");
    }
    case "opencritic.com": {
      // https://opencritic.com/game/12090/elden-ring
      const matches = opencriticRegex.exec(url.pathname);
      if (matches === null) return undefined;
      // The regex has one capture group for the numeric ID
      return matches[1];
    }
    case "www.igdb.com": {
      // https://www.igdb.com/games/elden-ring
      return url.pathname.replace("/games/", "").replace(/\/$/, "");
    }
    default: {
      logger.warn({ hostname: url.hostname }, "Pcgamingwiki, unknown host");
      return undefined;
    }
  }
}

/**
 * Extracts a rating for a specific review source from the infobox.
 */
function getRating(
  $: CheerioAPI,
  ratingElements: Cheerio<Element>,
  source: MetadataSource,
): GameMetadataRating | undefined {
  const providerEle = ratingElements.filter(
    (_, el) =>
      $(el).text().trim().toLocaleLowerCase() === source.toLocaleLowerCase(),
  );
  if (providerEle.length === 0) return undefined;

  const reviewEle = providerEle
    .first()
    .parent()
    .find(".template-infobox-info")
    .find("a")
    .first();

  const href = reviewEle.attr("href");
  if (!href) {
    logger.info(`pcgamingwiki: failed to get review href for ${source}`);
    return undefined;
  }

  const ratingObj = ratingProviderReview({
    rating: reviewEle.text().trim(),
  });
  if (ratingObj instanceof type.errors) {
    logger.info(
      { summary: ratingObj.summary },
      "pcgamingwiki: failed to parse review rating",
    );
    return undefined;
  }

  const id = parseIdFromHref(href);
  if (!id) return undefined;

  return {
    mReviewHref: href,
    metadataId: id,
    metadataSource: source,
    mReviewCount: 0,
    mReviewRating: ratingObj.rating / 100,
  };
}

/**
 * Parses the reception/review section from the game's infobox.
 * Extracts ratings from Metacritic, IGDB, and OpenCritic.
 */
export function parseReception(
  $: CheerioAPI,
  infoBoxEle: Cheerio<Element>,
): GameMetadataRating[] {
  const receptionEle = infoBoxEle
    .find(".template-infobox-header")
    .filter((_, el) => $(el).text().trim() === "Reception");

  if (receptionEle.length === 0) return [];

  const ratingElements = infoBoxEle.find(".template-infobox-type");

  const results: GameMetadataRating[] = [];
  for (const source of [
    MetadataSource.Metacritic,
    MetadataSource.IGDB,
    MetadataSource.OpenCritic,
  ]) {
    const rating = getRating($, ratingElements, source);
    if (rating) results.push(rating);
  }

  return results;
}

/**
 * Parses the wiki's string array format.
 * Handles both comma-separated strings and arrays with empty values.
 */
export function parseWikiStringArray(input: string | string[]): string[] {
  const cleanStr = (str: string): string => {
    return str.replace("Company:", "").trim();
  };

  const results: string[] = [];
  if (Array.isArray(input)) {
    input.forEach((c) => {
      const clean = cleanStr(c);
      if (clean !== "") results.push(clean);
    });
  } else {
    const items = input.split(",");
    items.forEach((item) => {
      const clean = cleanStr(item);
      if (clean !== "") results.push(clean);
    });
  }

  return results;
}

/**
 * Parses the wiki's ISO timestamp format (may contain multiple dates separated by ';').
 */
export function parseTS(isoStr: string): DateTime {
  return DateTime.fromISO(isoStr.split(";")[0]!);
}

/**
 * Extracts the first URL from the wiki's website format:
 * "[https://www.example.com www.example.com]"
 */
export function parseWebsitesGetFirst(websiteStr?: string | null): string {
  if (websiteStr === undefined || websiteStr === null) return "";
  return websiteStr.replaceAll(/\[|]/g, "").split(" ")[0] ?? "";
}

/**
 * Compiles tags from the game's categorization fields.
 */
export function compileTags(game: PCGamingWikiGame): string[] {
  const results: string[] = [];

  const properties: StringArrayKeys<PCGamingWikiGame>[] = [
    "Art styles",
    "Genres",
    "Modes",
    "Pacing",
    "Perspectives",
    "Themes",
  ];

  properties.forEach((p) => {
    if (game[p] === null) return;
    results.push(...parseWikiStringArray(game[p]));
  });

  return results;
}
