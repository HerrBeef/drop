import { MetadataSource } from "~/prisma/client/enums";
import type { MetadataProvider } from ".";
import { HeadwaterUserAgent } from ".";
import type {
  GameMetadataSearchResult,
  _FetchGameMetadataParams,
  GameMetadata,
  _FetchCompanyMetadataParams,
  CompanyMetadata,
} from "./types";
import * as jdenticon from "jdenticon";
import { logger } from "~/server/internal/logging";

const FDROID_DEFAULT_REPO = "https://f-droid.org/repo";
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

interface FDroidRepo {
  name: string;
  icon: string;
  address: string;
  description: string;
}

interface FDroidAppMetadata {
  name: string;
  summary?: string;
  description?: string;
  authorName?: string;
  authorEmail?: string;
  authorWebSite?: string;
  webSite?: string;
  sourceCode?: string;
  issueTracker?: string;
  changelog?: string;
  license?: string;
  categories?: string[];
  added?: number;
  lastUpdated?: number;
  suggestedVersionCode?: string;
  suggestedVersionName?: string;
}

interface FDroidVersion {
  versionName: string;
  versionCode: number;
  size?: number;
  minSdkVersion?: number;
  targetSdkVersion?: number;
  maxSdkVersion?: number;
  hash?: string;
  hashType?: string;
  sig?: string;
  signer?: string;
  androidVersionName?: string;
  androidVersionCode?: number;
  permissions?: string[];
  features?: string[];
  nativecode?: string[];
  added?: number;
  file?: string;
  srcname?: string;
}

interface FDroidPackage {
  metadata: FDroidAppMetadata;
  versions: Record<string, FDroidVersion>;
}

interface FDroidIndexV2 {
  repo: FDroidRepo;
  packages: Record<string, FDroidPackage>;
  requests?: {
    install: string[];
    uninstall: string[];
  };
}

interface CachedIndex {
  data: FDroidIndexV2;
  fetchedAt: number;
  repoUrl: string;
}

const indexCache = new Map<string, CachedIndex>();

/**
 * F-Droid metadata provider.
 *
 * Fetches app metadata from F-Droid-compatible repositories (index-v2.json).
 * Supports the default f-droid.org repo and custom repo URLs via the
 * `fdroidRepoUrl` application setting.
 */
export class FDroidProvider implements MetadataProvider {
  private repoUrl: string;

  constructor(repoUrl?: string) {
    this.repoUrl = repoUrl ?? FDROID_DEFAULT_REPO;
  }

  name() {
    return "F-Droid";
  }

  source() {
    return MetadataSource.FDroid;
  }

  private getIndexUrl(): string {
    return `${this.repoUrl}/index-v2.json`;
  }

  private async fetchIndex(): Promise<FDroidIndexV2> {
    const cacheKey = this.repoUrl;
    const cached = indexCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      return cached.data;
    }

    const url = this.getIndexUrl();
    logger.debug(`Fetching F-Droid index from ${url}`);

    try {
      const response = await fetch(url, {
        headers: { "User-Agent": HeadwaterUserAgent },
      });

      if (!response.ok) {
        throw new Error(`F-Droid index fetch failed: ${response.status}`);
      }

      const data = (await response.json()) as FDroidIndexV2;
      indexCache.set(cacheKey, {
        data,
        fetchedAt: Date.now(),
        repoUrl: this.repoUrl,
      });

      return data;
    } catch (e) {
      logger.warn({ err: e, url }, "Failed to fetch F-Droid index");
      throw e;
    }
  }

  private packageToSearchResult(
    packageName: string,
    pkg: FDroidPackage,
  ): GameMetadataSearchResult {
    const meta = pkg.metadata;
    const iconUrl = `${this.repoUrl}/${packageName}/icon.png`;

    return {
      id: packageName,
      name: meta.name ?? packageName,
      icon: iconUrl,
      description: meta.summary ?? "",
      year: meta.added
        ? new Date(meta.added).getFullYear()
        : new Date().getFullYear(),
    };
  }

  async search(query: string): Promise<GameMetadataSearchResult[]> {
    const index = await this.fetchIndex();
    const lowerQuery = query.toLowerCase();
    const results: GameMetadataSearchResult[] = [];

    for (const [packageName, pkg] of Object.entries(index.packages)) {
      const meta = pkg.metadata;
      const name = (meta.name ?? "").toLowerCase();
      const summary = (meta.summary ?? "").toLowerCase();

      if (
        packageName.toLowerCase().includes(lowerQuery) ||
        name.includes(lowerQuery) ||
        summary.includes(lowerQuery)
      ) {
        results.push(this.packageToSearchResult(packageName, pkg));
      }

      if (results.length >= 20) break;
    }

    return results;
  }

  async fetchGame({
    id,
    company,
    createObject,
  }: _FetchGameMetadataParams): Promise<GameMetadata> {
    const index = await this.fetchIndex();
    const pkg = index.packages[id];

    if (!pkg) {
      throw new Error(`Package ${id} not found in F-Droid index`);
    }

    const meta = pkg.metadata;
    const packageName = id;

    // Get the latest version
    const versions = Object.values(pkg.versions).sort(
      (a, b) => b.versionCode - a.versionCode,
    );
    const latestVersion = versions[0];

    // Fetch icon
    let iconId;
    try {
      const iconUrl = `${this.repoUrl}/${packageName}/icon.png`;
      const iconResponse = await fetch(iconUrl, {
        headers: { "User-Agent": HeadwaterUserAgent },
      });
      if (iconResponse.ok) {
        const iconBuffer = await iconResponse.arrayBuffer();
        iconId = createObject(Buffer.from(iconBuffer));
      } else {
        throw new Error("Icon not found");
      }
    } catch {
      const icon = jdenticon.toPng(meta.name ?? packageName, 512);
      iconId = createObject(icon);
    }

    // Build description from available fields
    const descriptionParts: string[] = [];
    if (meta.description) descriptionParts.push(meta.description);
    if (meta.changelog && latestVersion) {
      descriptionParts.push(`\n## Changelog\n${meta.changelog}`);
    }

    // Map categories to tags
    const tags = (meta.categories ?? []).map((c) =>
      c.toLowerCase().replace(/_/g, " "),
    );

    // Build developers from author info using the company callback
    const developers = [];
    if (meta.authorName) {
      const dev = await company(meta.authorName);
      if (dev) developers.push(dev);
    }

    return {
      id: packageName,
      name: meta.name ?? packageName,
      edition: latestVersion?.versionName,
      shortDescription: meta.summary ?? "",
      description: descriptionParts.join("\n\n") || meta.summary || "",
      released: meta.added ? new Date(meta.added) : new Date(),
      publishers: [],
      developers,
      tags,
      reviews: [],
      ageRatings: [],
      icon: iconId,
      coverId: iconId,
      bannerId: iconId,
      images: [iconId],
    };
  }

  async fetchCompany(
    _params: _FetchCompanyMetadataParams,
  ): Promise<CompanyMetadata | undefined> {
    return undefined;
  }
}
