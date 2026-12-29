import { beforeEach, describe, expect, it, vi } from "vitest";
import { CertificateAuthority } from "./ca";
import type { CertificateStore } from "./ca-store";

const mocks = vi.hoisted(() => ({
  generateRootCa: vi.fn(),
  generateClientCert: vi.fn(),
  info: vi.fn(),
}));

vi.mock("../services/torrential/droplet-interface", () => ({
  dropletInterface: {
    generateRootCa: mocks.generateRootCa,
    generateClientCert: mocks.generateClientCert,
  },
}));

vi.mock("../logging", () => ({ logger: { info: mocks.info } }));

const root = { priv: "root-key", cert: "root-cert" };
const server = { priv: "server-key", cert: "server-cert" };

function makeStore() {
  return {
    store: vi.fn(),
    fetch: vi.fn(),
    blacklistCertificate: vi.fn(),
    checkBlacklistCertificate: vi.fn(),
  } satisfies CertificateStore;
}

describe("certificate authority", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.generateRootCa.mockResolvedValue(root);
    mocks.generateClientCert.mockResolvedValue(server);
  });

  it("generates and stores a missing root and server certificate", async () => {
    const store = makeStore();
    const values = new Map<string, { priv: string; cert: string }>();
    store.fetch.mockImplementation(async (name) => values.get(name));
    store.store.mockImplementation(async (name, data) => {
      values.set(name, data);
    });
    store.checkBlacklistCertificate.mockResolvedValue(false);

    await CertificateAuthority.new(store);

    expect(mocks.generateRootCa).toHaveBeenCalledTimes(1);
    expect(store.store).toHaveBeenCalledWith("ca", root);
    expect(mocks.generateClientCert).toHaveBeenCalledWith(
      "server",
      "Drop Server",
      root,
    );
  });

  it("reuses an existing root and server certificate", async () => {
    const store = makeStore();
    store.fetch.mockImplementation(async (name) => {
      if (name === "ca") return root;
      if (name === "client:server") return server;
      return undefined;
    });
    store.checkBlacklistCertificate.mockResolvedValue(false);

    await CertificateAuthority.new(store);

    expect(mocks.generateRootCa).not.toHaveBeenCalled();
    expect(mocks.generateClientCert).not.toHaveBeenCalled();
    expect(store.store).not.toHaveBeenCalled();
  });

  it("generates client certificates from the stored root", async () => {
    const store = makeStore();
    store.fetch.mockResolvedValue(root);
    const ca = new CertificateAuthority(store, root);

    await expect(
      ca.generateClientCertificate("client-1", "Client One"),
    ).resolves.toEqual(server);
    expect(mocks.generateClientCert).toHaveBeenCalledWith(
      "client-1",
      "Client One",
      root,
    );
  });

  it("rejects client generation without a root", async () => {
    const store = makeStore();
    store.fetch.mockResolvedValue(undefined);
    const ca = new CertificateAuthority(store, root);

    await expect(
      ca.generateClientCertificate("client-1", "Client"),
    ).rejects.toThrow("Certificate authority not initialised");
  });

  it("stores certificates under the client key", async () => {
    const store = makeStore();
    const ca = new CertificateAuthority(store, root);

    await ca.storeClientCertificate("client-1", server);

    expect(store.store).toHaveBeenCalledWith("client:client-1", server);
  });

  it("fetches certificates unless blacklisted", async () => {
    const store = makeStore();
    store.checkBlacklistCertificate.mockResolvedValue(false);
    store.fetch.mockResolvedValue(server);
    const ca = new CertificateAuthority(store, root);

    await expect(ca.fetchClientCertificate("client-1")).resolves.toEqual(
      server,
    );
    expect(store.checkBlacklistCertificate).toHaveBeenCalledWith(
      "client:client-1",
    );
    expect(store.fetch).toHaveBeenCalledWith("client:client-1");
  });

  it("does not fetch blacklisted certificates", async () => {
    const store = makeStore();
    store.checkBlacklistCertificate.mockResolvedValue(true);
    const ca = new CertificateAuthority(store, root);

    await expect(
      ca.fetchClientCertificate("client-1"),
    ).resolves.toBeUndefined();
    expect(store.fetch).not.toHaveBeenCalled();
  });

  it("blacklists clients by their certificate key", async () => {
    const store = makeStore();
    const ca = new CertificateAuthority(store, root);

    await ca.blacklistClient("client-1");

    expect(store.blacklistCertificate).toHaveBeenCalledWith("client:client-1");
  });
});
