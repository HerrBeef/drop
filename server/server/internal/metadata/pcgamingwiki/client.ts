import * as cheerio from "cheerio";
import type { NitroFetchOptions, NitroFetchRequest } from "nitropack";
import cacheHandler from "../../cache";
import { systemConfig } from "../../config/sys-conf";
import { MissingMetadataProviderConfig } from "..";
import type {
  PCGamingWikiCargoResult,
  PCGamingWikiLoginResult,
  PCGamingWikiLoginToken,
  PCGamingWikiPageContent,
  PCGamingWikiParseRawPage,
} from "./types";
import { parseReception } from "./parser";

// Api Docs: https://www.pcgamingwiki.com/wiki/PCGamingWiki:API
// Good tool for helping build cargo queries: https://www.pcgamingwiki.com/wiki/Special:CargoQuery

export class PCGamingWikiClient {
  private apiCache = cacheHandler.createCache<
    PCGamingWikiParseRawPage | PCGamingWikiCargoResult<unknown>
  >("PCGamingWiki");
  private requestQueue: Promise<void> = Promise.resolve();
  private nextRequestAt = 0;
  private cookies = new Map<string, string>();
  private loginPromise: Promise<void> | undefined;
  private username: string;
  private password: string;
  private userAgent = `Headwater/${systemConfig.getHeadwaterVersion()} (https://github.com/HerrBeef/headwater)`;

  constructor(providerName: string) {
    this.username = process.env.PCGAMINGWIKI_BOT_USERNAME ?? "";
    this.password = process.env.PCGAMINGWIKI_BOT_PASSWORD ?? "";
    if (!this.username)
      throw new MissingMetadataProviderConfig(
        "PCGAMINGWIKI_BOT_USERNAME",
        providerName,
      );
    if (!this.password)
      throw new MissingMetadataProviderConfig(
        "PCGAMINGWIKI_BOT_PASSWORD",
        providerName,
      );
  }

  async request<T>(
    query: URLSearchParams,
    options?: NitroFetchOptions<NitroFetchRequest, "get" | "post">,
  ) {
    const finalURL = `https://www.pcgamingwiki.com/w/api.php?${query.toString()}`;
    const cacheKey = `response:${finalURL}`;
    const cacheable =
      query.get("action") !== "login" &&
      !(query.get("action") === "query" && query.get("meta") === "tokens");
    if (cacheable) {
      const cached = await this.apiCache.get(cacheKey);
      if (cached !== null) return cached as T;
    }

    const response = await this.enqueueRequest<T>(finalURL, options);
    const hasApiError =
      typeof response === "object" && response !== null && "error" in response;
    if (cacheable && !hasApiError) {
      await this.apiCache.set(
        cacheKey,
        response as PCGamingWikiParseRawPage | PCGamingWikiCargoResult<unknown>,
        {
          ttl: 6 * 60 * 60 * 1000,
        },
      );
    }

    return response;
  }

  private async enqueueRequest<T>(
    url: string,
    options?: NitroFetchOptions<NitroFetchRequest, "get" | "post">,
  ) {
    const request = this.requestQueue.then(async () => {
      const delay = this.nextRequestAt - Date.now();
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));

      const headers = new Headers(options?.headers);
      headers.set("User-Agent", this.userAgent);
      if (this.cookies.size > 0) {
        headers.set(
          "Cookie",
          [...this.cookies.entries()]
            .map(([name, value]) => `${name}=${value}`)
            .join("; "),
        );
      }
      this.nextRequestAt = Date.now() + 1000;

      const response = await $fetch.raw<T>(url, { ...options, headers });
      for (const setCookie of response.headers.getSetCookie()) {
        const cookie = setCookie.split(";", 1)[0] ?? "";
        if (cookie === "") continue;
        const separator = cookie.indexOf("=");
        if (separator > 0)
          this.cookies.set(
            cookie.slice(0, separator),
            cookie.slice(separator + 1),
          );
      }
      return response._data as T;
    });

    this.requestQueue = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  private async authenticate() {
    if (!this.loginPromise) {
      this.loginPromise = this.login().catch((error: unknown) => {
        this.loginPromise = undefined;
        throw error;
      });
    }
    await this.loginPromise;
  }

  private async login() {
    const tokenResponse = await this.request<PCGamingWikiLoginToken>(
      new URLSearchParams({
        action: "query",
        meta: "tokens",
        type: "login",
        format: "json",
      }),
    );
    const loginResponse = await this.request<PCGamingWikiLoginResult>(
      new URLSearchParams({ action: "login", format: "json" }),
      {
        method: "post",
        body: new URLSearchParams({
          lgname: this.username,
          lgpassword: this.password,
          lgtoken: tokenResponse.query.tokens.logintoken,
        }),
      },
    );
    if (loginResponse.login.result !== "Success")
      throw new Error(
        `PCGamingWiki login failed: ${loginResponse.login.reason ?? loginResponse.login.result}`,
      );
  }

  async cargoQuery<T>(
    query: URLSearchParams,
    options?: NitroFetchOptions<NitroFetchRequest, "get" | "post">,
  ) {
    await this.authenticate();
    const response = await this.request<PCGamingWikiCargoResult<T>>(
      query,
      options,
    );
    if (response.error !== undefined)
      throw new Error(`Error in pcgamingwiki cargo query`);
    return response;
  }

  /**
   * Gets the raw wiki page content for parsing.
   * Requested values are unstable compared to cargo queries.
   */
  async getPageContent(pageID: string): Promise<PCGamingWikiPageContent> {
    const searchParams = new URLSearchParams({
      action: "parse",
      format: "json",
      pageid: pageID,
    });
    const res = await this.request<PCGamingWikiParseRawPage>(searchParams);
    const $ = cheerio.load(res.parse.text["*"]);

    const introductionEle = $(".introduction").first();
    introductionEle.find("sup").remove();

    const infoBoxEle = $(".template-infobox").first();
    const reception = parseReception($, infoBoxEle);
    const coverImageSrc = infoBoxEle
      .find(".template-infobox-cover img")
      .first()
      .attr("src");
    const coverImage = coverImageSrc
      ? new URL(coverImageSrc, "https://www.pcgamingwiki.com").toString()
      : undefined;

    return {
      shortIntro: introductionEle.find("p").first().text().trim(),
      introduction: introductionEle.text().trim(),
      reception,
      coverImage,
    };
  }
}
