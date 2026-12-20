import fs from "node:fs";
import path from "node:path";
import prisma from "../db/database";
import libraryManager from "../library";
import { sanitizeIsoName, unescapeCommandPath } from "./names";
import { MAX_READ_SIZE, parseVisoMask, type VfsEntry } from "./protocol";
import { buildVirtualIso, findParamSfo, VirtualIsoHandle } from "./viso";

export interface Ps3netsrvFileHandle {
  size: bigint;
  mtime: bigint;
  read(offset: bigint, length: number): Promise<Buffer>;
  close(): Promise<void>;
}

export interface Ps3netsrvVfs {
  stat(path: string): Promise<VfsEntry | undefined>;
  listDir(path: string): Promise<VfsEntry[] | undefined>;
  openFile(path: string): Promise<Ps3netsrvFileHandle | undefined>;
  dirSize(path: string): Promise<bigint | undefined>;
}

interface IsoSource {
  libraryId: string;
  gamePath: string;
  versionPath: string;
  filename: string;
}

interface JbGameSource {
  root: string;
}

const PS3ISO_DIR = "/PS3ISO";
const GAMES_DIR = "/GAMES";

class LocalFileHandle implements Ps3netsrvFileHandle {
  private fd: number;

  constructor(
    absolutePath: string,
    public size: bigint,
    public mtime: bigint,
  ) {
    this.fd = fs.openSync(absolutePath, "r");
  }

  async read(offset: bigint, length: number): Promise<Buffer> {
    const capped = Math.min(length, MAX_READ_SIZE);
    const buf = Buffer.alloc(capped);
    const bytesRead = fs.readSync(this.fd, buf, 0, capped, Number(offset));
    return buf.subarray(0, bytesRead);
  }

  async close(): Promise<void> {
    fs.closeSync(this.fd);
  }
}

function entryFromStat(name: string, stat: fs.Stats): VfsEntry {
  return {
    name,
    isDirectory: stat.isDirectory(),
    size: stat.isDirectory() ? 0n : BigInt(stat.size),
    mtime: BigInt(Math.floor(stat.mtimeMs / 1000)),
  };
}

/**
 * Exposes Headwater libraries as a ps3netsrv filesystem.
 *
 * - Games whose version has a launch configuration linked to an emulator and
 *   pointing at an ISO file are published under /PS3ISO/<game name>.iso.
 * - Games whose emulator-linked launch configuration points inside a
 *   PS3_GAME folder (folder-based dumps) are published under /GAMES/<game
 *   name>. Their contents are browsable read-only, and opening the
 *   PS3_VISO_MASK prefixed path (the mask webMAN MOD uses when mounting a
 *   folder) serves an on-the-fly generated virtual ISO. The DVD mask serves
 *   the same folder as a generic virtual ISO.
 */
export class LibraryVfs implements Ps3netsrvVfs {
  private async fetchEmulatedVersions() {
    return await prisma.gameVersion.findMany({
      where: {
        launches: {
          some: {
            emulatorId: { not: null },
          },
        },
      },
      select: {
        versionId: true,
        versionPath: true,
        launches: {
          select: { command: true },
        },
        game: {
          select: {
            mName: true,
            libraryId: true,
            libraryPath: true,
          },
        },
      },
    });
  }

  private async discoverIsos(): Promise<Map<string, IsoSource>> {
    const versions = await this.fetchEmulatedVersions();

    const isos = new Map<string, IsoSource>();
    for (const version of versions) {
      if (!version.versionPath) continue;
      const launch = version.launches.find((l) =>
        unescapeCommandPath(l.command).toLowerCase().endsWith(".iso"),
      );
      if (!launch) continue;

      const source: IsoSource = {
        libraryId: version.game.libraryId,
        gamePath: version.game.libraryPath,
        versionPath: version.versionPath,
        filename: unescapeCommandPath(launch.command),
      };

      let virtualName = `${sanitizeIsoName(version.game.mName)}.iso`;
      if (isos.has(virtualName)) {
        virtualName = `${sanitizeIsoName(version.game.mName)} (${sanitizeIsoName(version.versionPath)}).iso`;
      }
      if (isos.has(virtualName)) {
        virtualName = `${sanitizeIsoName(version.game.mName)} (${version.versionId.slice(0, 8)}).iso`;
      }
      if (isos.has(virtualName)) continue;

      isos.set(virtualName, source);
    }

    return isos;
  }

  private async discoverJbGames(): Promise<Map<string, JbGameSource>> {
    const versions = await this.fetchEmulatedVersions();

    const games = new Map<string, JbGameSource>();
    for (const version of versions) {
      if (!version.versionPath) continue;

      for (const launch of version.launches) {
        const command = unescapeCommandPath(launch.command);
        const match = /(^|\/)ps3_game\//i.exec(command);
        if (!match) continue;

        const versionDir = await libraryManager.resolveVersionDir(
          version.game.libraryId,
          version.game.libraryPath,
          version.versionPath,
        );
        if (!versionDir) continue;

        const rootRel = command.slice(0, match.index + match[1].length);
        const root = path.join(versionDir, rootRel);
        if (!findParamSfo(root)) continue;

        let virtualName = sanitizeIsoName(version.game.mName);
        if (games.has(virtualName)) {
          virtualName = `${sanitizeIsoName(version.game.mName)} (${sanitizeIsoName(version.versionPath)})`;
        }
        if (games.has(virtualName)) {
          virtualName = `${sanitizeIsoName(version.game.mName)} (${version.versionId.slice(0, 8)})`;
        }
        if (games.has(virtualName)) continue;

        games.set(virtualName, { root });
        break;
      }
    }

    return games;
  }

  private async resolveIso(
    path: string,
    prefetchedIsos?: Map<string, IsoSource>,
  ): Promise<
    { entry: VfsEntry; absolutePath: string; source: IsoSource } | undefined
  > {
    if (!path.startsWith(`${PS3ISO_DIR}/`)) return undefined;
    const virtualName = path.slice(PS3ISO_DIR.length + 1);
    if (virtualName.includes("/")) return undefined;

    const isos = prefetchedIsos ?? (await this.discoverIsos());
    const source = isos.get(virtualName);
    if (!source) return undefined;

    const resolved = await libraryManager.resolveVersionFile(
      source.libraryId,
      source.gamePath,
      source.versionPath,
      source.filename,
    );
    if (!resolved) return undefined;

    return {
      entry: {
        name: virtualName,
        isDirectory: false,
        size: BigInt(resolved.size),
        mtime: BigInt(Math.floor(resolved.mtimeMs / 1000)),
      },
      absolutePath: resolved.absolutePath,
      source,
    };
  }

  /**
   * Resolves a path inside /GAMES to a real file or directory within a JB
   * game root. Confined to the root: symlinks escaping the root are rejected.
   */
  private async resolveJbPath(
    virtualPath: string,
  ): Promise<
    { game: JbGameSource; absolutePath: string; stat: fs.Stats } | undefined
  > {
    const match = /^\/GAMES\/([^/]+)(\/.*)?$/.exec(virtualPath);
    if (!match) return undefined;

    const games = await this.discoverJbGames();
    const game = games.get(match[1]);
    if (!game) return undefined;

    const relPath = match[2] ?? "";
    const candidate = path.join(game.root, relPath);
    if (!fs.existsSync(candidate)) return undefined;

    const rootReal = fs.realpathSync(game.root);
    const real = fs.realpathSync(candidate);
    if (real !== rootReal && !real.startsWith(rootReal + path.sep)) {
      return undefined;
    }

    return { game, absolutePath: real, stat: fs.statSync(real) };
  }

  async stat(path: string): Promise<VfsEntry | undefined> {
    if (path === "/") {
      return { name: "", isDirectory: true, size: 0n, mtime: 0n };
    }
    if (path === PS3ISO_DIR) {
      return { name: "PS3ISO", isDirectory: true, size: 0n, mtime: 0n };
    }
    if (path === GAMES_DIR) {
      return { name: "GAMES", isDirectory: true, size: 0n, mtime: 0n };
    }

    const iso = await this.resolveIso(path);
    if (iso) return iso.entry;

    const jb = await this.resolveJbPath(path);
    if (jb) return entryFromStat(path.split("/").pop()!, jb.stat);

    return undefined;
  }

  async listDir(virtualPath: string): Promise<VfsEntry[] | undefined> {
    if (virtualPath === "/") {
      return [
        { name: "PS3ISO", isDirectory: true, size: 0n, mtime: 0n },
        { name: "GAMES", isDirectory: true, size: 0n, mtime: 0n },
      ];
    }

    if (virtualPath === GAMES_DIR) {
      const games = await this.discoverJbGames();
      return [...games.keys()].map((name) => ({
        name,
        isDirectory: true,
        size: 0n,
        mtime: 0n,
      }));
    }

    if (virtualPath === PS3ISO_DIR) {
      const isos = await this.discoverIsos();
      const entries: VfsEntry[] = [];
      for (const virtualName of isos.keys()) {
        const iso = await this.resolveIso(`${PS3ISO_DIR}/${virtualName}`, isos);
        if (!iso) continue;
        entries.push(iso.entry);
      }
      return entries;
    }

    const jb = await this.resolveJbPath(virtualPath);
    if (jb && jb.stat.isDirectory()) {
      return fs
        .readdirSync(jb.absolutePath, { withFileTypes: true })
        .map((entry) =>
          entryFromStat(
            entry.name,
            fs.statSync(path.join(jb.absolutePath, entry.name)),
          ),
        );
    }

    return undefined;
  }

  async openFile(path: string): Promise<Ps3netsrvFileHandle | undefined> {
    const masked = parseVisoMask(path);
    if (masked) {
      const match = /^\/GAMES\/([^/]+)$/.exec(masked.path);
      if (!match) return undefined;

      const games = await this.discoverJbGames();
      const game = games.get(match[1]);
      if (!game) return undefined;

      const built = buildVirtualIso({
        root: game.root,
        ps3Mode: masked.ps3Mode,
      });
      return new VirtualIsoHandle(built, new Date());
    }

    const iso = await this.resolveIso(path);
    if (iso) {
      return new LocalFileHandle(
        iso.absolutePath,
        iso.entry.size,
        iso.entry.mtime,
      );
    }

    const jb = await this.resolveJbPath(path);
    if (jb && jb.stat.isFile()) {
      return new LocalFileHandle(
        jb.absolutePath,
        BigInt(jb.stat.size),
        BigInt(Math.floor(jb.stat.mtimeMs / 1000)),
      );
    }

    return undefined;
  }

  async dirSize(path: string): Promise<bigint | undefined> {
    const stat = await this.stat(path);
    if (!stat) return undefined;
    if (!stat.isDirectory) return stat.size;

    const entries = await this.listDir(path);
    if (!entries) return undefined;

    let total = 0n;
    for (const entry of entries) {
      const childSize = await this.dirSize(
        path === "/" ? `/${entry.name}` : `${path}/${entry.name}`,
      );
      if (childSize !== undefined) total += childSize;
    }
    return total;
  }
}
