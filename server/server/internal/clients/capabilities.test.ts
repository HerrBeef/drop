import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClientCapabilities } from "~/prisma/client/enums";
import capabilityManager, {
  InternalClientCapability,
  validCapabilities,
} from "./capabilities";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("../db/database", () => ({
  default: {
    client: {
      findUnique: mocks.findUnique,
      updateMany: mocks.updateMany,
    },
  },
}));

const databaseCapabilities = [
  [InternalClientCapability.PeerAPI, ClientCapabilities.PeerAPI],
  [InternalClientCapability.CloudSaves, ClientCapabilities.CloudSaves],
  [InternalClientCapability.TrackPlaytime, ClientCapabilities.TrackPlaytime],
  [InternalClientCapability.ApkInstall, ClientCapabilities.ApkInstall],
  [InternalClientCapability.IntentLaunch, ClientCapabilities.IntentLaunch],
] as const;

describe("client capabilities", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue({ capabilities: [] });
    mocks.updateMany.mockResolvedValue({ count: 1 });
  });

  it("exposes every supported internal capability", () => {
    expect(validCapabilities).toEqual([
      "peerAPI",
      "userStatus",
      "cloudSaves",
      "trackPlaytime",
      "apkInstall",
      "intentLaunch",
    ]);
  });

  it.each(validCapabilities)(
    "accepts configuration for %s",
    async (capability) => {
      await expect(
        capabilityManager.validateCapabilityConfiguration(capability, {}),
      ).resolves.toBe(true);
    },
  );

  it("rejects unknown capabilities", async () => {
    await expect(
      capabilityManager.validateCapabilityConfiguration(
        "unknown" as InternalClientCapability,
        {},
      ),
    ).resolves.toBe(false);
  });

  it.each(databaseCapabilities)(
    "adds %s to a client",
    async (capability, stored) => {
      await capabilityManager.upsertClientCapability(
        capability,
        {},
        "client-1",
      );

      expect(mocks.findUnique).toHaveBeenCalledWith({
        where: { id: "client-1" },
        select: { capabilities: true },
      });
      expect(mocks.updateMany).toHaveBeenCalledWith({
        where: { id: "client-1" },
        data: { capabilities: { push: stored } },
      });
    },
  );

  it.each(databaseCapabilities)(
    "does not duplicate %s",
    async (capability, stored) => {
      mocks.findUnique.mockResolvedValue({ capabilities: [stored] });

      await capabilityManager.upsertClientCapability(
        capability,
        {},
        "client-1",
      );

      expect(mocks.updateMany).not.toHaveBeenCalled();
    },
  );

  it("rejects an unknown client", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await expect(
      capabilityManager.upsertClientCapability(
        InternalClientCapability.PeerAPI,
        {},
        "missing",
      ),
    ).rejects.toThrow("Invalid client ID");
  });

  it("reports user status upserts as unimplemented", async () => {
    await expect(
      capabilityManager.upsertClientCapability(
        InternalClientCapability.UserStatus,
        {},
        "client-1",
      ),
    ).rejects.toThrow("Function not implemented.");
  });
});
