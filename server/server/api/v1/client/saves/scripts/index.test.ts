import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import getHandler from "./[slug].get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  listScripts: vi.fn(),
  getScript: vi.fn(),
  scriptRatingGroupBy: vi.fn(),
  scriptVerificationFindMany: vi.fn(),
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({
  default: { verify: mocks.jwtVerify },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    client: {
      findUnique: mocks.clientFindUnique,
      updateMany: mocks.clientUpdateMany,
    },
    scriptRating: {
      groupBy: mocks.scriptRatingGroupBy,
    },
    scriptVerification: {
      findMany: mocks.scriptVerificationFindMany,
    },
  },
}));

vi.mock("~/server/internal/saveScripts", () => ({
  default: {
    listScripts: mocks.listScripts,
    getScript: mocks.getScript,
  },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({ user: { id: "user-1", admin: false } })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("GET /api/v1/client/saves/scripts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.scriptRatingGroupBy.mockResolvedValue([]);
    mocks.scriptVerificationFindMany.mockResolvedValue([]);
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(listHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns list of scripts when client has CloudSaves capability", async () => {
    mockClient(["CloudSaves"]);
    const mockScripts = [
      {
        name: "unity-template.rhai",
        slug: "unity-template",
        type: "rhai",
        downloadUrl: "https://example.com/unity-template.rhai",
        htmlUrl: "https://github.com/example/unity-template.rhai",
      },
      {
        name: "generic-template.yml",
        slug: "generic-template",
        type: "ludusavi",
        downloadUrl: "https://example.com/generic-template.yml",
        htmlUrl: "https://github.com/example/generic-template.yml",
      },
    ];
    mocks.listScripts.mockResolvedValue(mockScripts);
    mocks.scriptRatingGroupBy.mockResolvedValue([
      {
        scriptSlug: "unity-template",
        _avg: { rating: 4.5 },
        _count: { rating: 10 },
      },
    ]);
    mocks.scriptVerificationFindMany.mockResolvedValue([
      { scriptSlug: "unity-template", status: "VERIFIED" },
    ]);

    const result = await listHandler(makeClientEvent({}));

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      slug: "unity-template",
      averageRating: 4.5,
      totalRatings: 10,
      verificationStatus: "VERIFIED",
    });
    expect(result[1]).toMatchObject({
      slug: "generic-template",
      averageRating: 0,
      totalRatings: 0,
      verificationStatus: "PENDING",
    });
    expect(mocks.listScripts).toHaveBeenCalledOnce();
  });

  it("returns empty list when no scripts available", async () => {
    mockClient(["CloudSaves"]);
    mocks.listScripts.mockResolvedValue([]);
    mocks.scriptRatingGroupBy.mockResolvedValue([]);
    mocks.scriptVerificationFindMany.mockResolvedValue([]);

    const result = await listHandler(makeClientEvent({}));

    expect(result).toEqual([]);
  });
});

describe("GET /api/v1/client/saves/scripts/[slug]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(
      getHandler(makeClientEvent({ params: { slug: "unity-template" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the slug is missing", async () => {
    mockClient(["CloudSaves"]);
    await expect(getHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 404 when script not found", async () => {
    mockClient(["CloudSaves"]);
    mocks.getScript.mockResolvedValue(null);

    await expect(
      getHandler(makeClientEvent({ params: { slug: "nonexistent" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns script content when found", async () => {
    mockClient(["CloudSaves"]);
    const mockContent = {
      name: "unity-template.rhai",
      slug: "unity-template",
      type: "rhai" as const,
      content: "let paths = [];\npaths",
    };
    mocks.getScript.mockResolvedValue(mockContent);

    const result = await getHandler(
      makeClientEvent({ params: { slug: "unity-template" } }),
    );

    expect(result).toEqual(mockContent);
    expect(mocks.getScript).toHaveBeenCalledWith("unity-template");
  });
});
