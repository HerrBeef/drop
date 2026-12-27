import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import getRatingsHandler from "./index.get";
import postRatingHandler from "./index.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  scriptRatingFindMany: vi.fn(),
  scriptRatingUpsert: vi.fn(),
  scriptVerificationFindUnique: vi.fn(),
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
      findMany: mocks.scriptRatingFindMany,
      upsert: mocks.scriptRatingUpsert,
    },
    scriptVerification: {
      findUnique: mocks.scriptVerificationFindUnique,
    },
  },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({
          user: { id: "user-1", username: "testuser", admin: false },
        })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("GET /api/v1/client/saves/scripts/[slug]/ratings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(
      getRatingsHandler(makeClientEvent({ params: { slug: "test-script" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the slug is missing", async () => {
    mockClient(["CloudSaves"]);
    await expect(getRatingsHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("returns ratings with average and verification status", async () => {
    mockClient(["CloudSaves"]);
    mocks.scriptRatingFindMany.mockResolvedValue([
      {
        rating: 5,
        comment: "Great script",
        createdAt: new Date(),
        user: { username: "user1", displayName: "User 1" },
      },
      {
        rating: 4,
        comment: null,
        createdAt: new Date(),
        user: { username: "user2", displayName: "User 2" },
      },
    ]);
    mocks.scriptVerificationFindUnique.mockResolvedValue({
      status: "VERIFIED",
      notes: "Tested on Windows 11",
      updatedAt: new Date(),
    });

    const result = await getRatingsHandler(
      makeClientEvent({ params: { slug: "test-script" } }),
    );

    expect(result.slug).toBe("test-script");
    expect(result.totalRatings).toBe(2);
    expect(result.averageRating).toBe(4.5);
    expect(result.verification.status).toBe("VERIFIED");
  });

  it("returns empty ratings with PENDING verification for new scripts", async () => {
    mockClient(["CloudSaves"]);
    mocks.scriptRatingFindMany.mockResolvedValue([]);
    mocks.scriptVerificationFindUnique.mockResolvedValue(null);

    const result = await getRatingsHandler(
      makeClientEvent({ params: { slug: "new-script" } }),
    );

    expect(result.totalRatings).toBe(0);
    expect(result.averageRating).toBe(0);
    expect(result.verification.status).toBe("PENDING");
  });
});

describe("POST /api/v1/client/saves/scripts/[slug]/ratings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(
      postRatingHandler(
        makeClientEvent({
          params: { slug: "test-script" },
          body: { rating: 5 },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 for invalid rating values", async () => {
    mockClient(["CloudSaves"]);
    await expect(
      postRatingHandler(
        makeClientEvent({
          params: { slug: "test-script" },
          body: { rating: 6 },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      postRatingHandler(
        makeClientEvent({
          params: { slug: "test-script" },
          body: { rating: 0 },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("creates or updates a rating", async () => {
    mockClient(["CloudSaves"]);
    const mockRating = {
      id: "rating-1",
      scriptSlug: "test-script",
      userId: "user-1",
      rating: 5,
      comment: "Excellent",
    };
    mocks.scriptRatingUpsert.mockResolvedValue(mockRating);

    const result = await postRatingHandler(
      makeClientEvent({
        params: { slug: "test-script" },
        body: { rating: 5, comment: "Excellent" },
      }),
    );

    expect(result).toEqual(mockRating);
    expect(mocks.scriptRatingUpsert).toHaveBeenCalledOnce();
  });
});
