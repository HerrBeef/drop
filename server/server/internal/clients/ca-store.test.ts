import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dbCertificateStore, fsCertificateStore } from "./ca-store";

const mocks = vi.hoisted(() => ({
  getDataFolder: vi.fn(),
  upsert: vi.fn(),
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("../config/sys-conf", () => ({
  systemConfig: { getDataFolder: mocks.getDataFolder },
}));

vi.mock("../db/database", () => ({
  default: {
    certificate: {
      upsert: mocks.upsert,
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
    },
  },
}));

let dataFolder: string;
const bundle = { priv: "private-key", cert: "certificate" };

describe("filesystem certificate store", () => {
  beforeEach(() => {
    dataFolder = mkdtempSync(path.join(tmpdir(), "headwater-certs-"));
    mocks.getDataFolder.mockReturnValue(dataFolder);
  });

  afterEach(() => {
    rmSync(dataFolder, { recursive: true, force: true });
  });

  it("stores and fetches JSON certificate bundles", async () => {
    const store = fsCertificateStore();

    await store.store("ca", bundle);

    await expect(store.fetch("ca")).resolves.toEqual(bundle);
  });

  it("returns undefined for a missing certificate", async () => {
    const store = fsCertificateStore();

    await expect(store.fetch("missing")).resolves.toBeUndefined();
  });

  it("stores and checks blacklist entries", async () => {
    const store = fsCertificateStore();

    await expect(store.checkBlacklistCertificate("client:one")).resolves.toBe(
      false,
    );
    await store.blacklistCertificate("client:one");
    await expect(store.checkBlacklistCertificate("client:one")).resolves.toBe(
      true,
    );
  });

  it("keeps blacklist entries separate from certificates", async () => {
    const store = fsCertificateStore();
    await store.store("client:one", bundle);

    await store.blacklistCertificate("client:one");

    await expect(store.fetch("client:one")).resolves.toEqual(bundle);
  });
});

describe("database certificate store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("upserts certificate bundles", async () => {
    await dbCertificateStore().store("ca", bundle);

    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { id: "ca" },
      create: { id: "ca", privateKey: bundle.priv, certificate: bundle.cert },
      update: { privateKey: bundle.priv, certificate: bundle.cert },
    });
  });

  it("fetches and maps certificate bundles", async () => {
    mocks.findUnique.mockResolvedValue({
      privateKey: bundle.priv,
      certificate: bundle.cert,
    });

    await expect(dbCertificateStore().fetch("ca")).resolves.toEqual(bundle);
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: "ca" },
      select: { privateKey: true, certificate: true },
    });
  });

  it("returns undefined for a missing certificate", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(
      dbCertificateStore().fetch("missing"),
    ).resolves.toBeUndefined();
  });

  it("marks certificates as blacklisted", async () => {
    await dbCertificateStore().blacklistCertificate("client:one");

    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "client:one" },
      data: { blacklisted: true },
    });
  });

  it("returns the stored blacklist state", async () => {
    mocks.findUnique.mockResolvedValue({ blacklisted: false });

    await expect(
      dbCertificateStore().checkBlacklistCertificate("client:one"),
    ).resolves.toBe(false);
  });

  it("treats missing blacklist rows as blacklisted", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(
      dbCertificateStore().checkBlacklistCertificate("missing"),
    ).resolves.toBe(true);
  });
});
