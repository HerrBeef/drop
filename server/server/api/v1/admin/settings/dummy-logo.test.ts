import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import dummyDataHandler from "./dummy-data.get";
import logoHandler from "./logo.post";

const mocks = vi.hoisted(() => ({
  getUserACL: vi.fn(),
  allowSystemACL: vi.fn(),
  gameFindFirst: vi.fn(),
  handleFileUpload: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: {
    getUserACL: mocks.getUserACL,
    allowSystemACL: mocks.allowSystemACL,
  },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    game: { findFirst: mocks.gameFindFirst },
  },
}));

vi.mock("~/server/internal/utils/handlefileupload", () => ({
  handleFileUpload: mocks.handleFileUpload,
}));

describe("GET /api/v1/admin/settings/dummy-data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserACL.mockResolvedValue({ id: "user-1" });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.getUserACL.mockResolvedValue(undefined);
    await expect(dummyDataHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the first game as dummy data", async () => {
    const game = { id: "g1", mName: "Dummy" };
    mocks.gameFindFirst.mockResolvedValue(game);

    const result = await dummyDataHandler(makeEvent({}));

    expect(result).toEqual({ game });
  });

  it("returns null game when the library is empty", async () => {
    mocks.gameFindFirst.mockResolvedValue(null);
    const result = await dummyDataHandler(makeEvent({}));
    expect(result).toEqual({ game: null });
  });
});

describe("POST /api/v1/admin/settings/logo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
  });

  it("rejects non-admins with 403", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);
    await expect(logoHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("rejects with 400 when the upload fails", async () => {
    mocks.handleFileUpload.mockResolvedValue(null);
    await expect(logoHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 400 when no file was uploaded", async () => {
    mocks.handleFileUpload.mockResolvedValue([[], {}, vi.fn(), vi.fn()]);
    await expect(logoHandler(makeEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("pulls the upload and returns the logo id", async () => {
    const pull = vi.fn();
    mocks.handleFileUpload.mockResolvedValue([["logo1"], {}, pull, vi.fn()]);

    const result = await logoHandler(makeEvent({}));

    expect(result).toEqual({ id: "logo1" });
    expect(pull).toHaveBeenCalled();
  });
});
