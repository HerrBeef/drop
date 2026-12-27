import cacheHandler from "../cache";
import { logger } from "../logging";

/** GitHub repository containing community save scripts and manifests. */
const COMMUNITY_REPO = "HerrBeef/headwater-save-scripts";
const COMMUNITY_BRANCH = "main";
const RAW_BASE = `https://raw.githubusercontent.com/${COMMUNITY_REPO}/${COMMUNITY_BRANCH}`;
const API_BASE = `https://api.github.com/repos/${COMMUNITY_REPO}/contents`;

/** Cache TTL in seconds (1 hour). */
const CACHE_TTL = 3600;

/** A save detection script or manifest entry. */
export interface SaveScriptEntry {
  /** File name (e.g., "unity-template.rhai") */
  name: string;
  /** Game slug derived from filename (e.g., "unity-template") */
  slug: string;
  /** Type of script */
  type: "rhai" | "ludusavi";
  /** Download URL for the raw content */
  downloadUrl: string;
  /** GitHub HTML URL for viewing */
  htmlUrl: string;
}

/** Full content of a save script or manifest. */
export interface SaveScriptContent {
  /** File name */
  name: string;
  /** Game slug */
  slug: string;
  /** Type of script */
  type: "rhai" | "ludusavi";
  /** Raw content of the file */
  content: string;
}

/** GitHub API directory listing entry. */
interface GitHubContentEntry {
  name: string;
  path: string;
  download_url: string | null;
  html_url: string;
  type: string;
}

/**
 * Manages fetching and caching of community-contributed save detection
 * scripts and Ludusavi manifests from the headwater-save-scripts repository.
 */
class SaveScriptsManager {
  private listCache =
    cacheHandler.createCache<SaveScriptEntry[]>("saveScripts:list");
  private contentCache = cacheHandler.createCache<SaveScriptContent>(
    "saveScripts:content",
  );

  /**
   * List all available save scripts and manifests from the community repo.
   * Results are cached for 1 hour.
   */
  async listScripts(): Promise<SaveScriptEntry[]> {
    const cacheKey = "all";
    const cached = await this.listCache.get(cacheKey);
    if (cached !== null && cached !== undefined) {
      return cached as SaveScriptEntry[];
    }

    const entries: SaveScriptEntry[] = [];

    // Fetch Rhai scripts
    const rhaiScripts = await this.fetchDirectory("scripts", "rhai");
    entries.push(...rhaiScripts);

    // Fetch Ludusavi manifests
    const manifests = await this.fetchDirectory("manifests", "ludusavi");
    entries.push(...manifests);

    await this.listCache.set(cacheKey, entries, { ttl: CACHE_TTL });
    return entries;
  }

  /**
   * Get a specific script or manifest by game slug.
   * Searches both scripts/ and manifests/ directories.
   */
  async getScript(slug: string): Promise<SaveScriptContent | null> {
    const cacheKey = slug;
    const cached = await this.contentCache.get(cacheKey);
    if (cached !== null && cached !== undefined) {
      return cached as SaveScriptContent;
    }

    // Try Rhai script first
    const rhaiResult = await this.fetchContent("scripts", slug, "rhai");
    if (rhaiResult !== null) {
      await this.contentCache.set(cacheKey, rhaiResult, { ttl: CACHE_TTL });
      return rhaiResult;
    }

    // Try Ludusavi manifest
    const manifestResult = await this.fetchContent(
      "manifests",
      slug,
      "ludusavi",
    );
    if (manifestResult !== null) {
      await this.contentCache.set(cacheKey, manifestResult, { ttl: CACHE_TTL });
      return manifestResult;
    }

    return null;
  }

  /**
   * Fetch the list of files in a directory from the GitHub API.
   */
  private async fetchDirectory(
    dir: string,
    type: "rhai" | "ludusavi",
  ): Promise<SaveScriptEntry[]> {
    const url = `${API_BASE}/${dir}`;
    try {
      const response = await $fetch<GitHubContentEntry[]>(url, {
        headers: {
          "User-Agent": "Headwater-Server",
          Accept: "application/vnd.github.v3+json",
        },
      });

      const extension = type === "rhai" ? ".rhai" : ".yml";
      return response
        .filter(
          (entry) => entry.type === "file" && entry.name.endsWith(extension),
        )
        .map((entry) => ({
          name: entry.name,
          slug: entry.name.replace(extension, ""),
          type,
          downloadUrl: entry.download_url ?? `${RAW_BASE}/${dir}/${entry.name}`,
          htmlUrl: entry.html_url,
        }));
    } catch (error) {
      logger.warn({ err: error, dir }, "Failed to fetch from community repo");
      return [];
    }
  }

  /**
   * Fetch the raw content of a specific file.
   */
  private async fetchContent(
    dir: string,
    slug: string,
    type: "rhai" | "ludusavi",
  ): Promise<SaveScriptContent | null> {
    const extension = type === "rhai" ? ".rhai" : ".yml";
    const filename = `${slug}${extension}`;
    const url = `${RAW_BASE}/${dir}/${filename}`;

    try {
      const content = await $fetch<string>(url, {
        headers: {
          "User-Agent": "Headwater-Server",
        },
        responseType: "text",
      });

      return {
        name: filename,
        slug,
        type,
        content,
      };
    } catch {
      // File not found — this is expected when searching both directories
      return null;
    }
  }

  /**
   * Get a specific Ludusavi manifest by game slug.
   * Only searches the manifests/ directory.
   */
  async getLudusaviManifest(slug: string): Promise<SaveScriptContent | null> {
    const cacheKey = `ludusavi:${slug}`;
    const cached = await this.contentCache.get(cacheKey);
    if (cached !== null && cached !== undefined) {
      return cached as SaveScriptContent;
    }

    const result = await this.fetchContent("manifests", slug, "ludusavi");
    if (result !== null) {
      await this.contentCache.set(cacheKey, result, { ttl: CACHE_TTL });
    }
    return result;
  }

  /**
   * List all available Ludusavi manifests from the community repo.
   */
  async listLudusaviManifests(): Promise<SaveScriptEntry[]> {
    const cacheKey = "ludusavi:all";
    const cached = await this.listCache.get(cacheKey);
    if (cached !== null && cached !== undefined) {
      return cached as SaveScriptEntry[];
    }

    const manifests = await this.fetchDirectory("manifests", "ludusavi");
    await this.listCache.set(cacheKey, manifests, { ttl: CACHE_TTL });
    return manifests;
  }

  /**
   * Clear all cached scripts (useful for forcing a refresh).
   */
  async clearCache(): Promise<void> {
    await this.listCache.clear();
    await this.contentCache.clear();
  }
}

export const saveScriptsManager = new SaveScriptsManager();
export default saveScriptsManager;
