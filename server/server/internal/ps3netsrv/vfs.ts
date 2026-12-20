import fs from "node:fs";
import prisma from "../db/database";
import libraryManager from "../library";
import { sanitizeIsoName, unescapeCommandPath } from "./names";
import { MAX_READ_SIZE, type VfsEntry } from "./protocol";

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

/**
 * Exposes Headwater libraries as a ps3netsrv filesystem.
 *
 * Games whose version has a launch configuration linked to an emulator and
 * pointing at an ISO file are published under /PS3ISO/<game name>.iso.
 * Folder-based dumps (JB format) are not converted to virtual ISOs; /GAMES is
 * exposed as an empty directory for client compatibility.
 */
export class LibraryVfs implements Ps3netsrvVfs {
  private async discoverIsos(): Promise<Map<string, IsoSource>> {
    const versions = await prisma.gameVersion.findMany({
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
    return iso?.entry;
  }

  async listDir(path: string): Promise<VfsEntry[] | undefined> {
    if (path === GAMES_DIR) return [];

    if (path === "/") {
      return [
        { name: "PS3ISO", isDirectory: true, size: 0n, mtime: 0n },
        { name: "GAMES", isDirectory: true, size: 0n, mtime: 0n },
      ];
    }

    if (path === PS3ISO_DIR) {
      const isos = await this.discoverIsos();
      const entries: VfsEntry[] = [];
      for (const virtualName of isos.keys()) {
        const iso = await this.resolveIso(
          `${PS3ISO_DIR}/${virtualName}`,
          isos,
        );
        if (!iso) continue;
        entries.push(iso.entry);
      }
      return entries;
    }

    return undefined;
  }

  async openFile(path: string): Promise<Ps3netsrvFileHandle | undefined> {
    const iso = await this.resolveIso(path);
    if (!iso) return undefined;

    return new LocalFileHandle(
      iso.absolutePath,
      iso.entry.size,
      iso.entry.mtime,
    );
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
